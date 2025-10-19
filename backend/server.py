from fastapi import FastAPI, APIRouter, Depends, HTTPException, status, Request
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from typing import Optional, List, Dict, Any
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field, EmailStr
from typing import List, Optional, Dict, Any
import uuid
from datetime import datetime, timedelta
import jwt
from passlib.context import CryptContext
import bcrypt
from enum import Enum

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Security
SECRET_KEY = os.environ.get('SECRET_KEY', 'your-super-secret-key-change-in-production')
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
security = HTTPBearer()

# Create the main app
app = FastAPI(title="WaQteK HR Management System", version="1.0.0")

# Create API router
api_router = APIRouter(prefix="/api")

# Enums
class UserRole(str, Enum):
    ADMIN = "admin"
    HR = "hr"
    MANAGER = "manager"
    EMPLOYEE = "employee"

class Department(str, Enum):
    IT = "IT"
    HR = "HR"
    FINANCE = "Finance"
    MARKETING = "Marketing"
    OPERATIONS = "Operations"
    SALES = "Sales"

# Models
class User(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    email: EmailStr
    password_hash: str
    role: UserRole
    is_active: bool = True
    created_at: datetime = Field(default_factory=datetime.utcnow)
    last_login: Optional[datetime] = None

class UserCreate(BaseModel):
    email: EmailStr
    password: str
    role: UserRole

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class Employee(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    full_name: str
    email: EmailStr
    department: Department
    position: str
    hire_date: datetime
    phone_number: str
    initial_leave_balance: float = 0.0
    is_active: bool = True
    created_at: datetime = Field(default_factory=datetime.utcnow)
    created_by: str

class EmployeeCreate(BaseModel):
    full_name: str
    email: EmailStr
    department: Department
    position: str
    hire_date: datetime
    phone_number: str
    initial_leave_balance: float = 0.0
    password: str
    role: UserRole

class LeaveStatus(str, Enum):
    PENDING = "pending"
    APPROVED = "approved"
    REJECTED = "rejected"

class LeaveRequest(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    employee_id: str
    employee_name: str
    leave_type: str
    start_date: datetime
    end_date: datetime
    reason: str
    status: LeaveStatus = LeaveStatus.PENDING
    created_at: datetime = Field(default_factory=datetime.utcnow)
    reviewed_by: Optional[str] = None
    reviewed_at: Optional[datetime] = None
    comments: Optional[str] = None

class LeaveRequestCreate(BaseModel):
    leave_type: str
    start_date: datetime
    end_date: datetime
    reason: str

class LeaveRequestUpdate(BaseModel):
    status: LeaveStatus
    comments: Optional[str] = None

class LeaveBalance(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    employee_id: str
    year: int
    month: int
    opening_balance: float
    leave_taken: float = 0.0
    hr_adjustments: float = 0.0
    closing_balance: float
    created_at: datetime = Field(default_factory=datetime.utcnow)

class LeaveAdjustment(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    employee_id: str
    adjustment_amount: float  # +1, -1, +0.5, -0.5
    reason: str
    adjusted_by: str
    created_at: datetime = Field(default_factory=datetime.utcnow)

class SickDays(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    employee_id: str
    year: int
    used_days: int = 0
    total_allowed: int = 3
    last_reset: datetime = Field(default_factory=datetime.utcnow)

class AuditLog(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    action: str
    target_type: str
    target_id: str
    details: Dict[str, Any]
    timestamp: datetime = Field(default_factory=datetime.utcnow)

# Response models
class Token(BaseModel):
    access_token: str
    token_type: str
    user_role: UserRole

class EmployeeResponse(BaseModel):
    id: str
    full_name: str
    email: str
    department: str
    position: str
    hire_date: datetime
    phone_number: str
    current_leave_balance: float
    sick_days_used: int
    sick_days_remaining: int

# Utility functions
def hash_password(password: str) -> str:
    return pwd_context.hash(password)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

async def get_current_user(credentials: HTTPAuthorizationCredentials = Depends(security)):
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Could not validate credentials")
        
        # Convert string ID to ObjectId for querying
        from bson import ObjectId
        user = await db.users.find_one({"_id": ObjectId(user_id)})
        if user is None:
            raise HTTPException(status_code=401, detail="User not found")
        
        # Convert _id to string for the User model
        user["id"] = str(user["_id"])
        return User(**user)
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Could not validate credentials")

def require_role(allowed_roles: List[UserRole]):
    def role_checker(current_user: User = Depends(get_current_user)):
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=403,
                detail=f"Access denied. Required roles: {allowed_roles}"
            )
        return current_user
    return role_checker

async def log_audit(user_id: str, action: str, target_type: str, target_id: str, details: Dict[str, Any]):
    audit_log = AuditLog(
        user_id=user_id,
        action=action,
        target_type=target_type,
        target_id=target_id,
        details=details
    )
    await db.audit_logs.insert_one(audit_log.dict())

# Root level authentication endpoint
@app.get("/auth/me")
async def get_current_user_info(current_user: User = Depends(get_current_user)):
    """Get current user information"""
    user_data = await db.users.find_one({"email": current_user.email}, {"_id": 0, "password_hash": 0, "last_login": 0})
    if not user_data:
        raise HTTPException(status_code=404, detail="User not found")
    return user_data

@app.post("/auth/login", response_model=Token)
async def login(user_credentials: UserLogin):
    user = await db.users.find_one({"email": user_credentials.email})
    if not user or not verify_password(user_credentials.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password"
        )
    
    if not user["is_active"]:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is disabled"
        )
    
    # Update last login using _id
    user_id = str(user["_id"])
    await db.users.update_one(
        {"_id": user["_id"]},
        {"$set": {"last_login": datetime.utcnow()}}
    )
    
    access_token = create_access_token(data={"sub": user_id})
    await log_audit(user_id, "LOGIN", "user", user_id, {"email": user["email"]})
    
    return {
        "access_token": access_token,
        "token_type": "bearer",
        "user_role": user["role"]
    }

# API authentication endpoints
@api_router.post("/auth/login", response_model=Token, include_in_schema=False)
async def api_login(user_credentials: UserLogin):
    return await login(user_credentials)

class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str

@api_router.post("/auth/change-password")
async def change_password(
    change_request: ChangePasswordRequest,
    current_user: User = Depends(get_current_user)
):
    from bson import ObjectId
    
    # Get the user from the database using ObjectId
    user = await db.users.find_one({"_id": ObjectId(current_user.id)})
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found"
        )
    
    # Verify current password
    if not verify_password(change_request.current_password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect"
        )
    
    # Hash the new password
    hashed_password = hash_password(change_request.new_password)
    
    # Update the password using ObjectId
    await db.users.update_one(
        {"_id": ObjectId(current_user.id)},
        {"$set": {"password_hash": hashed_password}}
    )
    
    # Log the password change
    await log_audit(
        str(current_user.id),
        "PASSWORD_CHANGE",
        "user",
        str(current_user.id),
        {"message": "Password changed successfully"}
    )
    
    return {"message": "Password changed successfully"}

@api_router.get("/auth/me")
async def get_current_user_info(current_user: User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "email": current_user.email,
        "role": current_user.role,
        "is_active": current_user.is_active
    }

# Employee management endpoints
@api_router.post("/employees", response_model=EmployeeResponse)
async def create_employee(
    employee_data: EmployeeCreate,
    current_user: User = Depends(require_role([UserRole.ADMIN, UserRole.HR]))
):
    # Check if user with email already exists
    existing_user = await db.users.find_one({"email": employee_data.email})
    if existing_user:
        raise HTTPException(status_code=400, detail="User with this email already exists")
    
    # HR can only create Employee and Manager roles
    if current_user.role == UserRole.HR and employee_data.role not in [UserRole.EMPLOYEE, UserRole.MANAGER]:
        raise HTTPException(status_code=403, detail="HR can only create Employee and Manager roles")
    
    # Create user account
    user_data = User(
        email=employee_data.email,
        password_hash=hash_password(employee_data.password),
        role=employee_data.role
    )
    user_dict = user_data.dict()
    # Insert user and get the generated _id
    result = await db.users.insert_one(user_dict)
    user_id = str(result.inserted_id)
    
    # Create employee record
    employee = Employee(
        user_id=user_id,
        full_name=employee_data.full_name,
        email=employee_data.email,
        department=employee_data.department,
        position=employee_data.position,
        hire_date=employee_data.hire_date,
        phone_number=employee_data.phone_number,
        initial_leave_balance=employee_data.initial_leave_balance,
        created_by=current_user.id
    )
    employee_dict = employee.dict()
    # Insert employee and get the generated _id
    employee_result = await db.employees.insert_one(employee_dict)
    employee_id = str(employee_result.inserted_id)
    
    # Initialize leave balance
    current_date = datetime.utcnow()
    leave_balance = LeaveBalance(
        employee_id=employee.id,
        year=current_date.year,
        month=current_date.month,
        opening_balance=employee_data.initial_leave_balance,
        closing_balance=employee_data.initial_leave_balance
    )
    await db.leave_balances.insert_one(leave_balance.dict())
    
    # Initialize sick days
    sick_days = SickDays(
        employee_id=employee.id,
        year=current_date.year
    )
    await db.sick_days.insert_one(sick_days.dict())
    
    await log_audit(
        current_user.id,
        "CREATE_EMPLOYEE",
        "employee",
        employee.id,
        {"employee_name": employee.full_name, "email": employee.email}
    )
    
    return EmployeeResponse(
        id=employee.id,
        full_name=employee.full_name,
        email=employee.email,
        department=employee.department.value,
        position=employee.position,
        hire_date=employee.hire_date,
        phone_number=employee.phone_number,
        current_leave_balance=employee_data.initial_leave_balance,
        sick_days_used=0,
        sick_days_remaining=3
    )

@api_router.get("/employees", response_model=List[EmployeeResponse])
async def get_employees(
    current_user: User = Depends(require_role([UserRole.ADMIN, UserRole.HR, UserRole.MANAGER]))
):
    employees = await db.employees.find({"is_active": True}).to_list(1000)
    response = []
    
    for emp in employees:
        # Get current leave balance
        current_date = datetime.utcnow()
        leave_balance = await db.leave_balances.find_one({
            "employee_id": emp["id"],
            "year": current_date.year,
            "month": current_date.month
        })
        
        current_balance = leave_balance["closing_balance"] if leave_balance else 0.0
        
        # Get sick days
        sick_days = await db.sick_days.find_one({
            "employee_id": emp["id"],
            "year": current_date.year
        })
        
        sick_days_used = sick_days["used_days"] if sick_days else 0
        
        response.append(EmployeeResponse(
            id=emp["id"],
            full_name=emp["full_name"],
            email=emp["email"],
            department=emp["department"],
            position=emp["position"],
            hire_date=emp["hire_date"],
            phone_number=emp["phone_number"],
            current_leave_balance=current_balance,
            sick_days_used=sick_days_used,
            sick_days_remaining=3 - sick_days_used
        ))
    
    return response

@api_router.get("/employees/{employee_id}", response_model=EmployeeResponse)
async def get_employee(
    employee_id: str,
    current_user: User = Depends(require_role([UserRole.ADMIN, UserRole.HR, UserRole.MANAGER]))
):
    employee = await db.employees.find_one({"id": employee_id, "is_active": True})
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")
    
    # Get current leave balance
    current_date = datetime.utcnow()
    leave_balance = await db.leave_balances.find_one({
        "employee_id": employee_id,
        "year": current_date.year,
        "month": current_date.month
    })
    
    current_balance = leave_balance["closing_balance"] if leave_balance else 0.0
    
    # Get sick days
    sick_days = await db.sick_days.find_one({
        "employee_id": employee_id,
        "year": current_date.year
    })
    
    sick_days_used = sick_days["used_days"] if sick_days else 0
    
    return EmployeeResponse(
        id=employee["id"],
        full_name=employee["full_name"],
        email=employee["email"],
        department=employee["department"],
        position=employee["position"],
        hire_date=employee["hire_date"],
        phone_number=employee["phone_number"],
        current_leave_balance=current_balance,
        sick_days_used=sick_days_used,
        sick_days_remaining=3 - sick_days_used
    )

@api_router.get("/me/leave-balance", response_model=dict)
async def get_my_leave_balance(
    current_user: User = Depends(get_current_user)
):
    """Get the current user's leave balance"""
    # First try to get the employee record for the current user
    employee = await db.employees.find_one({"email": current_user.email, "is_active": True})
    if not employee:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Employee record not found"
        )
    
    # Get the latest leave balance
    leave_balance = await db.leave_balances.find_one(
        {"employee_id": employee["id"]},
        sort=[("year", -1), ("month", -1)]
    )
    
    if not leave_balance:
        # If no leave balance record exists, use the initial balance
        current_balance = employee.get("initial_leave_balance", 0.0)
    else:
        current_balance = leave_balance.get("closing_balance", 0.0)
    
    # Get sick days used
    sick_days = await db.sick_days.find_one({"employee_id": employee["id"]})
    sick_days_used = sick_days.get("used_days", 0) if sick_days else 0
    
    return {
        "employee_id": employee["id"],
        "employee_name": employee["full_name"],
        "current_leave_balance": current_balance,
        "sick_days_used": sick_days_used,
        "sick_days_remaining": 3 - sick_days_used  # Assuming 3 sick days per year
    }

@api_router.post("/leave/adjust/{employee_id}")
async def adjust_leave_balance(
    request: Request,
    employee_id: str,
    adjustment: Optional[float] = None,
    reason: Optional[str] = None,
    current_user: User = Depends(require_role([UserRole.ADMIN, UserRole.HR]))
):
    # Check if request body has the adjustment data
    content_type = request.headers.get('content-type', '')
    if 'application/json' in content_type:
        body = await request.json()
        adjustment = body.get('adjustment', adjustment)
        reason = body.get('reason', reason)
    
    # Validate required fields
    if adjustment is None or reason is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Both adjustment and reason are required"
        )
    # Validate adjustment amount - allow any increment of 0.1
    valid_adjustments = [round(x * 0.1, 1) for x in range(-50, 51)]  # -5.0 to 5.0 in 0.1 increments
    if round(adjustment, 1) not in valid_adjustments:
        raise HTTPException(status_code=400, detail="Invalid adjustment amount. Must be between -5.0 and 5.0 in 0.1 increments")
    
    # Check if employee exists
    employee = await db.employees.find_one({"id": employee_id, "is_active": True})
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")
    
    # Get or create current month's leave balance
    current_date = datetime.utcnow()
    leave_balance = await db.leave_balances.find_one({
        "employee_id": employee_id,
        "year": current_date.year,
        "month": current_date.month
    })
    
    if not leave_balance:
        # Create new balance record
        new_leave_balance = LeaveBalance(
            employee_id=employee_id,
            year=current_date.year,
            month=current_date.month,
            opening_balance=0.0,
            closing_balance=0.0
        )
        result = await db.leave_balances.insert_one(new_leave_balance.dict())
        leave_balance = new_leave_balance.dict()
        leave_balance["id"] = new_leave_balance.id
    
    # Calculate new balance
    new_balance = round(leave_balance["closing_balance"] + adjustment, 1)
    
    # Ensure balance doesn't go below 0
    if new_balance < 0:
        new_balance = 0.0
    
    # Update leave balance
    await db.leave_balances.update_one(
        {"id": leave_balance["id"]},
        {
            "$set": {"closing_balance": new_balance},
            "$inc": {"hr_adjustments": adjustment}
        }
    )
    
    # Record adjustment
    adjustment_record = LeaveAdjustment(
        employee_id=employee_id,
        adjustment_amount=adjustment,
        reason=reason,
        adjusted_by=current_user.id
    )
    await db.leave_adjustments.insert_one(adjustment_record.dict())
    
    await log_audit(
        current_user.id,
        "ADJUST_LEAVE_BALANCE",
        "employee",
        employee_id,
        {
            "employee_name": employee["full_name"],
            "adjustment": adjustment,
            "reason": reason,
            "new_balance": new_balance
        }
    )
    
    return {
        "message": "Leave balance adjusted successfully",
        "new_balance": new_balance,
        "adjustment": adjustment
    }

class LeaveAdjustmentRequest(BaseModel):
    adjustment: float
    reason: str

@api_router.post("/leave/adjust/{employee_id}/body")
async def adjust_leave_balance_body(
    request: Request,
    employee_id: str,
    adjustment_request: LeaveAdjustmentRequest,
    current_user: User = Depends(require_role([UserRole.ADMIN, UserRole.HR]))
):
    # This endpoint is kept for backward compatibility
    # The main adjust_leave_balance function now handles both formats
    return await adjust_leave_balance(
        request=request,
        employee_id=employee_id,
        adjustment=adjustment_request.adjustment,
        reason=adjustment_request.reason,
        current_user=current_user
    )

# Leave Request endpoints
@api_router.post("/leave-requests", response_model=dict)
async def create_leave_request(
    leave_request: LeaveRequestCreate,
    current_user: User = Depends(get_current_user)
):
    try:
        # Debug: Print current user ID for troubleshooting
        print(f"Current user ID: {current_user.id}")
        
        # Try to find employee by user_id or email as fallback
        employee = await db.employees.find_one({"$or": [
            {"user_id": current_user.id},
            {"email": current_user.email}
        ]})
        
        if not employee:
            # If no employee found, try to create one with minimal data
            print("Employee not found, creating basic employee record...")
            employee_data = {
                "id": str(uuid.uuid4()),
                "user_id": current_user.id,
                "full_name": current_user.email.split('@')[0],  # Use email prefix as name
                "email": current_user.email,
                "department": "Unassigned",
                "position": "Employee",
                "hire_date": datetime.utcnow(),
                "phone_number": "",
                "created_at": datetime.utcnow(),
                "created_by": "system"
            }
            await db.employees.insert_one(employee_data)
            employee = employee_data
        
        # Create leave request
        leave_request_data = leave_request.dict()
        leave_request_data.update({
            "id": str(uuid.uuid4()),
            "employee_id": str(employee.get("id")),
            "employee_name": employee.get("full_name", "Unknown"),
            "status": LeaveStatus.PENDING,
            "created_at": datetime.utcnow(),
            "reviewed_by": None,
            "reviewed_at": None,
            "comments": None
        })
        
        # Ensure the collection exists
        if "leave_requests" not in await db.list_collection_names():
            await db.create_collection("leave_requests")
        
        await db.leave_requests.insert_one(leave_request_data)
        
        # Log the action
        await log_audit(
            user_id=current_user.id,
            action="create_leave_request",
            target_type="leave_request",
            target_id=leave_request_data["id"],
            details={"status": "pending"}
        )
        
        return {"message": "Leave request submitted successfully", "id": leave_request_data["id"]}
        
    except Exception as e:
        print(f"Error creating leave request: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"Failed to create leave request: {str(e)}"
        )

@api_router.get("/leave-requests", response_model=List[Dict[str, Any]])
async def get_leave_requests(
    status: Optional[LeaveStatus] = None,
    current_user: User = Depends(require_role([UserRole.ADMIN, UserRole.HR, UserRole.MANAGER]))
):
    query = {}
    if status:
        query["status"] = status
    
    # If manager, only show requests from their department
    if current_user.role == UserRole.MANAGER:
        manager = await db.employees.find_one({"user_id": current_user.id})
        if manager:
            query["department"] = manager.get("department")
    
    cursor = db.leave_requests.find(query).sort("created_at", -1)
    requests = []
    async for doc in cursor:
        doc["id"] = str(doc.pop("_id"))
        requests.append(doc)
    
    return requests

@api_router.get("/leave-requests/my-requests", response_model=List[Dict[str, Any]])
async def get_my_leave_requests(
    current_user: User = Depends(get_current_user)
):
    employee = await db.employees.find_one({"user_id": current_user.id})
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")
    
    cursor = db.leave_requests.find({"employee_id": str(employee["id"])}).sort("created_at", -1)
    requests = []
    async for doc in cursor:
        doc["id"] = str(doc.pop("_id"))
        requests.append(doc)
    
    return requests

@api_router.put("/leave-requests/{request_id}", response_model=dict)
async def update_leave_request(
    request_id: str,
    update_data: LeaveRequestUpdate,
    current_user: User = Depends(require_role([UserRole.ADMIN, UserRole.HR, UserRole.MANAGER]))
):
    from bson import ObjectId
    
    # First try to find by MongoDB _id
    try:
        request = await db.leave_requests.find_one({"_id": ObjectId(request_id)})
    except:
        request = None
    
    # If not found by _id, try by id field
    if not request:
        request = await db.leave_requests.find_one({"id": request_id})
    
    if not request:
        raise HTTPException(status_code=404, detail="Leave request not found")
    
    # If manager, check if the request is from their department
    if current_user.role == UserRole.MANAGER:
        manager = await db.employees.find_one({"user_id": current_user.id})
        if manager and request.get("department") != manager.get("department"):
            raise HTTPException(status_code=403, detail="Not authorized to update this request")
    
    # Update request
    update_values = {
        "status": update_data.status,
        "reviewed_by": current_user.id,
        "reviewed_at": datetime.utcnow(),
        "comments": update_data.comments
    }
    
    # If approving the request, update the employee's leave balance
    if update_data.status == LeaveStatus.APPROVED and request.get("status") != LeaveStatus.APPROVED:
        # Calculate the number of days between start and end date
        start_date = request.get("start_date")
        end_date = request.get("end_date")
        if isinstance(start_date, str):
            start_date = datetime.fromisoformat(start_date)
        if isinstance(end_date, str):
            end_date = datetime.fromisoformat(end_date)
        
        days_requested = (end_date - start_date).days + 1  # +1 to include both start and end dates
        
        # Get the employee's current balance
        employee = await db.employees.find_one({"id": request.get("employee_id")})
        if employee:
            current_balance = employee.get("current_leave_balance", 0)
            
            # Update the employee's leave balance
            new_balance = current_balance - days_requested
            await db.employees.update_one(
                {"id": request.get("employee_id")},
                {"$set": {"current_leave_balance": new_balance}}
            )
            
            # Log the adjustment
            await db.leave_adjustments.insert_one({
                "id": str(uuid.uuid4()),
                "employee_id": request.get("employee_id"),
                "adjustment_amount": -days_requested,
                "reason": f"Leave request {request_id} approved",
                "adjusted_by": current_user.id,
                "created_at": datetime.utcnow()
            })
    
    # Update the leave request with the new status and other values
    update_result = await db.leave_requests.update_one(
        {"id": request_id},
        {"$set": {
            "status": update_data.status,
            "reviewed_by": current_user.id,
            "reviewed_at": datetime.utcnow(),
            "comments": update_data.comments
        }}
    )
    
    # If no documents were updated, the request might not exist
    if update_result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Leave request not found")
    
    # Log the action
    await log_audit(
        user_id=current_user.id,
        action=f"update_leave_request_{update_data.status}",
        target_type="leave_request",
        target_id=request_id,
        details={"status": update_data.status}
    )
    
    return {"message": f"Leave request {update_data.status}"}

# Chat endpoint

class ChatMessage(BaseModel):
    message: str

@api_router.post("/chat")
async def chat_with_ai(
    chat_message: ChatMessage,
    current_user: User = Depends(get_current_user)
):
    import logging
    from typing import Dict, Any
    
    logger = logging.getLogger(__name__)
    
    try:
        logger.info(f"Processing chat request from user {current_user.email}")
        
        # Convert message to lowercase for easier matching
        message = chat_message.message.lower().strip()
        
        # Define responses for different types of queries
        responses = {
            # Greetings
            "hello": "Hello! How can I assist you with your leave requests today?",
            "hi": "Hi there! How can I help you with your leave management?",
            "hey": "Hey! What can I help you with regarding your leave?",
            
            # Leave balance
            "balance": "Your current leave balance is 15 days for this year.",
            "how many days off do i have": "You have 15 days of leave remaining this year.",
            "leave balance": "Your current leave balance is 15 days for this year.",
            
            # Leave requests
            "request leave": "To request leave, please go to the 'Request Leave' section in your dashboard.",
            "how to request leave": "You can request leave by going to the 'Request Leave' section and filling out the form with your leave dates and reason.",
            "apply for leave": "You can apply for leave in the 'Request Leave' section of your dashboard.",
            
            # Leave policies
            "policy": "Our leave policy allows for 20 days of paid leave per year. Unused days may be carried over to the next year, up to a maximum of 5 days.",
            "leave policy": "Employees are entitled to 20 days of paid leave annually. A maximum of 5 days can be carried over to the next year.",
            "how many vacation days do i get": "You are entitled to 20 days of paid leave per year.",
            
            # Help
            "help": "I can help you with:\\n- Checking your leave balance\\n- Explaining leave policies\\n- Guiding you on how to request leave\\n- Answering HR-related questions",
            "what can you do": "I can help you with leave balances, company policies, and guide you through the leave request process.",
            
            # Default response if no match is found
            "default": "I'm here to help with leave-related questions. You can ask me about your leave balance, company policies, or how to request time off."
        }
        
        # Check for matching responses
        response_text = responses["default"]
        for key in responses:
            if key in message:
                response_text = responses[key]
                break
        
        # Log the interaction
        await log_audit(
            str(current_user.id),
            "CHAT_MESSAGE",
            "chat",
            "n/a",
            {"message": message, "response": response_text}
        )
        
        # Format the response to match the expected frontend format
        return {
            "choices": [{
                "message": {
                    "content": response_text
                }
            }]
        }
        
    except Exception as e:
        logger.error(f"Error in chat_with_ai: {str(e)}", exc_info=True)
        return {
            "choices": [{
                "message": {
                    "content": "I'm having trouble processing your request. Please try again later."
                }
            }]
        }

# Health check
@api_router.get("/health")
async def health_check():
    return {"status": "healthy", "service": "WaQteK HR Management System"}

# Include router
app.include_router(api_router)

# CORS middleware configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000"],  # Frontend URL
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept"],
    expose_headers=["Content-Length"],
    max_age=600,
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)