import React, { useState, useEffect, createContext, useContext } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import axios from 'axios';
import './App.css';

// Base configuration
const API_BASE_URL = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8000';

// Create a single axios instance for all API calls
const apiClient = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  timeout: 10000,
  headers: {
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  }
});

// Add auth token to all requests
apiClient.interceptors.request.use(config => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  console.log(`[API] ${config.method.toUpperCase()} ${config.url}`);
  return config;
});

// Add request interceptor
apiClient.interceptors.request.use(
  config => {
    console.log('[API] Request:', {
      url: config.url,
      method: config.method,
      headers: config.headers,
      data: config.data
    });
    return config;
  },
  error => {
    console.error('[API] Request Error:', error);
    return Promise.reject(error);
  }
);

// Add response interceptor
apiClient.interceptors.response.use(
  response => {
    console.log('[API] Response:', {
      url: response.config.url,
      status: response.status,
      headers: response.headers,
      data: response.data,
      fullResponse: response
    });
    return response;
  },
  error => {
    console.error('[API] Response Error:', {
      message: error.message,
      config: error.config,
      response: error.response?.data,
      status: error.response?.status
    });
    return Promise.reject(error);
  }
);

// Auth Context
const AuthContext = createContext();

const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('token');
    const userRole = localStorage.getItem('userRole');
    
    if (token && userRole) {
      // Set the token for authenticated requests
      apiClient.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      setUser({ token, role: userRole });
    }
    
    setLoading(false);
  }, []);

  const login = async (email, password) => {
    try {
      // Use apiClient for login (handles /auth/ prefix automatically)
      const response = await apiClient.post('/auth/login', { email, password });
      const { access_token, user_role } = response.data;
      
      // Store user data in localStorage
      localStorage.setItem('token', access_token);
      localStorage.setItem('userRole', user_role);
      
      // Update user state
      setUser({ token: access_token, role: user_role });
      
      return { success: true };
    } catch (error) {
      console.error('Login error:', error);
      return { 
        success: false, 
        error: error.response?.data?.detail || 'Login failed. Please check your credentials and try again.' 
      };
    }
  };

  const logout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('userRole');
    setUser(null);
  };

  const value = {
    user,
    login,
    logout,
    loading
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

// Protected Route Component
const ProtectedRoute = ({ children, allowedRoles = [] }) => {
  const { user } = useAuth();
  
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  
  if (allowedRoles.length > 0 && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }
  
  return children;
};

// Sidebar Navigation Component
const Sidebar = ({ currentPage, setCurrentPage, userRole }) => {
  const { logout } = useAuth();
  const navigate = useNavigate();

  // Different menu items based on user role
  const getMenuItems = () => {
    if (userRole === 'employee') {
      return [
        { id: 'leave-balance', label: 'Leave Balance', icon: '📊' },
        { id: 'request-leave', label: 'Request Leave', icon: '📝' },
        { id: 'settings', label: 'Settings', icon: '⚙️' }
      ];
    } else {
      return [
        { id: 'dashboard', label: 'Dashboard', icon: '🏠' },
        { id: 'employees', label: 'Employees', icon: '👥' },
        { id: 'leave', label: 'Leave Management', icon: '📅' },
        { id: 'settings', label: 'Settings', icon: '⚙️' }
      ];
    }
  };

  const menuItems = getMenuItems();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="fixed left-0 top-0 h-full w-55 bg-blue-800 text-white flex flex-col">
      <div className="p-6 border-b border-blue-700">
        <div className="flex items-center">
          <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center mr-3">
            <span className="text-lg font-bold">🕒</span>
          </div>
          <div>
            <h1 className="text-xl font-bold">WaQteK</h1>
            <p className="text-xs text-blue-300">وقتك - Your Time</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 py-4">
        {menuItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setCurrentPage(item.id)}
            className={`w-full flex items-center px-6 py-3 text-left hover:bg-blue-300 hover:bg-opacity-20 transition-colors ${
              currentPage === item.id ? 'bg-blue-700 border-r-4 border-blue-300' : ''
            }`}
          >
            <span className="text-lg mr-3">{item.icon}</span>
            <span className="text-sm font-medium">{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="p-4 border-t border-blue-700">
        <div className="text-xs text-blue-300 mb-2">
          Role: <span className="capitalize text-white">{userRole}</span>
        </div>
        <button
          onClick={handleLogout}
          className="w-full bg-red-600 hover:bg-red-700 text-white py-2 px-4 rounded text-sm transition-colors"
        >
          Logout
        </button>
      </div>
    </div>
  );
};

// Leave Balance Card Component
const LeaveBalanceCard = ({ currentEmployee }) => {
  if (!currentEmployee) {
    return <div>Loading employee data...</div>;
  }

  const { current_leave_balance, sick_days_used = 0 } = currentEmployee;
  const sickDaysRemaining = 3 - (sick_days_used || 0);
  
  // Calculate progress percentage (capped at 100%)
  const maxLeaveBalance = 30; // Assuming 30 days is the maximum possible balance
  const progressPercentage = Math.min((current_leave_balance / maxLeaveBalance) * 100, 100);

  return (
    <div className="bg-white rounded-xl shadow-sm p-6 w-80">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-gray-800">Leave Balance</h3>
        <div className="relative">
          <div className="w-16 h-16 relative">
            <svg className="w-16 h-16 transform -rotate-90" viewBox="0 0 100 100">
              <circle
                cx="50"
                cy="50"
                r="40"
                stroke="#e5e7eb"
                strokeWidth="8"
                fill="none"
              />
              <circle
                cx="50"
                cy="50"
                r="40"
                stroke="#3b82f6"
                strokeWidth="8"
                fill="none"
                strokeDasharray={`${progressPercentage * 2.51}, 251`}
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-lg font-bold text-gray-800">{current_leave_balance}</span>
            </div>
          </div>
        </div>
      </div>
      
      <div className="space-y-2">
        <div className="text-sm text-gray-600">
          <span className="font-medium">Current Balance:</span> {current_leave_balance} days available
        </div>
        
        <div className="flex items-center justify-between pt-2 border-t border-gray-200">
          <span className="text-sm text-gray-600">Sick Days</span>
          <div className="flex items-center">
            <span 
              className="text-lg cursor-pointer" 
              title={`${sick_days_used || 0}/3 used`}
            >
              💊
            </span>
            <span className="text-sm text-gray-600 ml-2">{sickDaysRemaining}/3 remaining</span>
          </div>
        </div>
      </div>
    </div>
  );
};

// Employee Table Component
const EmployeeTable = ({ employees, onEmployeeClick, onAddEmployee }) => {
  return (
    <div className="bg-white rounded-xl shadow-sm">
      <div className="p-6 border-b border-gray-200">
        <div className="flex justify-between items-center">
          <h3 className="text-lg font-semibold text-gray-800">Employees</h3>
          <button
            onClick={onAddEmployee}
            className="bg-blue-600 hover:bg-blue-700 text-white w-10 h-10 rounded-full flex items-center justify-center shadow-lg transition-colors"
          >
            <span className="text-xl">+</span>
          </button>
        </div>
      </div>
      
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Name
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Department
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Leave
              </th>
              <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                Status
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {employees.map((employee) => (
              <tr 
                key={employee.id} 
                className="hover:bg-gray-50 cursor-pointer h-15"
                onClick={() => onEmployeeClick(employee)}
              >
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="flex items-center">
                    <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center mr-3">
                      <span className="text-blue-600 font-medium text-sm">
                        {employee.full_name.split(' ').map(n => n[0]).join('')}
                      </span>
                    </div>
                    <div>
                      <div className="text-sm font-medium text-gray-900">{employee.full_name}</div>
                      <div className="text-sm text-gray-500">{employee.position}</div>
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  {employee.department}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                  {employee.current_leave_balance} days
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span className="inline-flex px-2 py-1 text-xs font-semibold rounded-full bg-green-100 text-green-800">
                    Active
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// Employee Leave Balance Component
const EmployeeLeaveBalanceContent = ({ currentEmployee }) => {
  const [leaveHistory, setLeaveHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const token = localStorage.getItem('token');
  const navigate = useNavigate();

  useEffect(() => {
    const fetchLeaveHistory = async () => {
      try {
        setLoading(true);
        const response = await apiClient.get('/leave-requests/my-requests', {
          headers: { Authorization: `Bearer ${token}` }
        });
        
        // Transform the response to match the expected format
        const formattedHistory = response.data.map(request => ({
          id: request.id,
          type: request.leave_type,
          days: request.days || 0,
          date: new Date(request.start_date).toLocaleDateString(),
          status: request.status.charAt(0).toUpperCase() + request.status.slice(1).toLowerCase(),
          reason: request.reason || 'No reason provided'
        }));
        
        setLeaveHistory(formattedHistory);
      } catch (error) {
        console.error('Error fetching leave history:', error);
        setError('Failed to load leave history. Please try again later.');
        
        // If unauthorized, redirect to login
        if (error.response?.status === 401) {
          navigate('/login');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchLeaveHistory();
  }, [token, navigate]);

  if (!currentEmployee) {
    return <div className="text-center py-8">Loading employee data...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Leave Balance Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-gradient-to-br from-blue-500 to-blue-600 text-white rounded-xl shadow-lg p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold opacity-90">Annual Leave Balance</h3>
              <p className="text-4xl font-bold mt-2">{currentEmployee.current_leave_balance}</p>
              <p className="text-sm opacity-90">days available</p>
            </div>
            <div className="text-6xl opacity-20">🏖️</div>
          </div>
        </div>

        <div className="bg-gradient-to-br from-green-500 to-green-600 text-white rounded-xl shadow-lg p-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold opacity-90">Sick Days</h3>
              <p className="text-4xl font-bold mt-2">{currentEmployee.sick_days_remaining}</p>
              <p className="text-sm opacity-90">out of 3 remaining</p>
            </div>
            <div className="text-6xl opacity-20">💊</div>
          </div>
        </div>
      </div>

      {/* Leave Calculation */}
      <div className="bg-white rounded-xl shadow-sm p-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Leave Calculation</h3>
        <div className="bg-blue-50 rounded-lg p-4">
          <div className="text-center">
            <p className="text-gray-600 mb-2">Your leave is calculated as:</p>
            <p className="text-xl font-semibold text-blue-600">
              2 days per month worked - leave taken = {currentEmployee.current_leave_balance} days available
            </p>
          </div>
        </div>
      </div>

      {/* Leave History */}
      <div className="bg-white rounded-xl shadow-sm">
        <div className="p-6 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-800">Recent Leave History</h3>
        </div>
        <div className="p-6">
          {leaveHistory.length > 0 ? (
            <div className="space-y-4">
              {leaveHistory.map((leave) => (
                <div key={leave.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                  <div className="flex items-center">
                    <div className={`w-3 h-3 rounded-full mr-3 ${
                      leave.status === 'Approved' ? 'bg-green-500' : 
                      leave.status === 'Pending' ? 'bg-yellow-500' : 'bg-red-500'
                    }`}></div>
                    <div>
                      <div className="font-medium text-gray-900">{leave.type}</div>
                      <div className="text-sm text-gray-500">{leave.reason}</div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-medium text-gray-900">{leave.days} days</div>
                    <div className="text-sm text-gray-500">{leave.date}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 text-gray-500">
              <div className="text-4xl mb-2">📝</div>
              <p>No leave history yet</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Employee Request Leave Component
const EmployeeRequestLeaveContent = ({ currentEmployee }) => {
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [showRequestForm, setShowRequestForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const token = localStorage.getItem('token');
  const navigate = useNavigate();

  // Fetch leave requests on component mount
  useEffect(() => {
    const fetchLeaveRequests = async () => {
      try {
        setLoading(true);
        const response = await apiClient.get('/leave-requests/my-requests', {
          headers: { Authorization: `Bearer ${token}` }
        });
        
        // Format the response data to match the expected format
        const formattedRequests = response.data.map(request => ({
          ...request,
          id: request.id.toString(),
          start_date: new Date(request.start_date).toLocaleDateString(),
          end_date: new Date(request.end_date).toLocaleDateString(),
          status: request.status.charAt(0).toUpperCase() + request.status.slice(1).toLowerCase()
        }));
        
        setLeaveRequests(formattedRequests);
      } catch (err) {
        console.error('Error fetching leave requests:', err);
        setError('Failed to load leave requests. Please try again later.');
        
        // If unauthorized, redirect to login
        if (err.response?.status === 401) {
          navigate('/login');
        }
      } finally {
        setLoading(false);
      }
    };

    if (token) {
      fetchLeaveRequests();
    } else {
      navigate('/login');
    }
  }, [token, navigate]);

  const quickRequestOptions = [
    { days: 1, leave_type: 'Annual', reason: 'Personal day off', icon: '🏠' },
    { days: 0.5, leave_type: 'Sick', reason: 'Medical appointment', icon: '🏥' },
    { days: 2, leave_type: 'Annual', reason: 'Weekend extension', icon: '🎉' },
    { days: 3, leave_type: 'Annual', reason: 'Short vacation', icon: '✈️' }
  ];

  const handleQuickRequest = async (option) => {
    try {
      const startDate = new Date();
      const endDate = new Date();
      endDate.setDate(startDate.getDate() + option.days);
      
      const requestData = {
        leave_type: option.leave_type,
        start_date: startDate.toISOString(),
        end_date: endDate.toISOString(),
        reason: option.reason
      };
      
      const response = await apiClient.post(
        '/leave-requests',
        requestData,
        {
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          }
        }
      );
      
      // Add the new request to the list
      const newRequest = {
        ...response.data,
        start_date: new Date(response.data.start_date).toLocaleDateString(),
        end_date: new Date(response.data.end_date).toLocaleDateString(),
        status: 'Pending'
      };
      
      setLeaveRequests(prev => [newRequest, ...prev]);
      alert('Leave request submitted successfully!');
    } catch (error) {
      console.error('Error submitting leave request:', error);
      alert(`Failed to submit leave request: ${error.response?.data?.detail || error.message}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* Quick Request Buttons */}
      <div className="bg-white rounded-xl shadow-sm p-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Quick Leave Requests</h3>
        <p className="text-gray-600 mb-6">Click any option below to submit a pre-filled leave request instantly:</p>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {quickRequestOptions.map((option, index) => (
            <button
              key={index}
              onClick={() => handleQuickRequest(option)}
              className="flex items-center p-4 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-colors group w-full text-left"
            >
              <div className="text-3xl mr-4">{option.icon}</div>
              <div>
                <div className="font-semibold text-gray-900 group-hover:text-blue-600">
                  {option.days} day{option.days !== 1 ? 's' : ''} off
                </div>
                <div className="text-sm text-gray-600">{option.reason}</div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Custom Request Form */}
      <div className="bg-white rounded-xl shadow-sm p-6">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-semibold text-gray-800">Custom Leave Request</h3>
          <button
            onClick={() => setShowRequestForm(!showRequestForm)}
            className="bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded-lg transition-colors"
          >
            {showRequestForm ? 'Cancel' : 'Custom Request'}
          </button>
        </div>

        {showRequestForm && (
          <CustomLeaveRequestForm 
            currentEmployee={currentEmployee}
            onSubmit={(request) => {
              setLeaveRequests(prev => [request, ...prev]);
              setShowRequestForm(false);
            }}
          />
        )}
      </div>

      {/* Current Balance Alert */}
      <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4">
        <div className="flex items-center">
          <div className="text-yellow-600 mr-3">⚠️</div>
          <div>
            <p className="text-yellow-800 font-medium">
              Current Leave Balance: {currentEmployee?.current_leave_balance || 0} days
            </p>
            <p className="text-yellow-700 text-sm">
              Make sure you have sufficient balance before submitting requests.
            </p>
          </div>
        </div>
      </div>

      {/* Recent Requests */}
      <div className="bg-white rounded-xl shadow-sm">
        <div className="p-6 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-800">My Leave Requests</h3>
        </div>
        <div className="divide-y divide-gray-200">
          {loading ? (
            <div className="p-6 text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mx-auto"></div>
              <p className="mt-2 text-gray-600">Loading leave requests...</p>
            </div>
          ) : error ? (
            <div className="p-6 text-center text-red-500">
              {error}
            </div>
          ) : leaveRequests.length > 0 ? (
            leaveRequests.map((request) => (
              <div key={request.id} className="p-6 hover:bg-gray-50 transition-colors">
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center">
                      <span className="text-lg mr-3">
                        {request.status === 'pending' ? '⏳' : 
                         request.status === 'approved' ? '✅' : '❌'}
                      </span>
                      <span className="font-medium">{request.leave_type}</span>
                      <span className="mx-2 text-gray-400">•</span>
                      <span className="text-sm text-gray-600">
                        {Math.ceil((new Date(request.end_date) - new Date(request.start_date)) / (1000 * 60 * 60 * 24) + 1)} days
                      </span>
                    </div>
                    <div className="ml-8 mt-1 text-sm text-gray-500">
                      {new Date(request.start_date).toLocaleDateString()} - {new Date(request.end_date).toLocaleDateString()}
                    </div>
                    {request.reason && (
                      <div className="ml-8 mt-2 text-sm text-gray-600">
                        <span className="font-medium">Reason:</span> {request.reason}
                      </div>
                    )}
                    {request.comments && request.status !== 'pending' && (
                      <div className="ml-8 mt-1 text-sm text-gray-600">
                        <span className="font-medium">
                          {request.status === 'approved' ? 'Approval' : 'Rejection'} Note:
                        </span> {request.comments}
                      </div>
                    )}
                  </div>
                  <span className={`px-2 py-1 text-xs rounded-full ${
                    request.status === 'pending' ? 'bg-yellow-100 text-yellow-800' :
                    request.status === 'approved' ? 'bg-green-100 text-green-800' :
                    'bg-red-100 text-red-800'
                  }`}>
                    {request.status}
                  </span>
                </div>
              </div>
            ))
          ) : (
            <div className="p-6 text-center text-gray-500">
              No leave requests found. Submit a request using the options above.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Custom Leave Request Form
const CustomLeaveRequestForm = ({ currentEmployee, onSubmit }) => {
  const [formData, setFormData] = useState({
    leave_type: 'Annual',
    start_date: '',
    end_date: '',
    reason: ''
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { user } = useAuth();

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    // Basic validation
    if (!formData.start_date || !formData.end_date || !formData.reason) {
      alert('Please fill in all required fields');
      return;
    }
    
    try {
      setIsSubmitting(true);
      const token = localStorage.getItem('token');
      
      // Format dates for backend
      const requestData = {
        leave_type: formData.leave_type,
        start_date: new Date(formData.start_date).toISOString(),
        end_date: new Date(formData.end_date).toISOString(),
        reason: formData.reason
      };
      
      console.log('Submitting leave request:', requestData);
      
      // Submit the leave request
      const response = await apiClient.post(
        '/leave-requests',
        requestData,
        {
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          }
        }
      );
      
      console.log('Leave request response:', response.data);
      
      // Call the parent's onSubmit handler if provided
      if (onSubmit) {
        onSubmit(response.data);
      }
      
      // Reset form
      setFormData({
        leave_type: 'Annual',
        start_date: '',
        end_date: '',
        reason: ''
      });
      
      alert('Leave request submitted successfully!');
    } catch (error) {
      console.error('Error submitting leave request:', error);
      console.error('Error response:', error.response?.data);
      alert(`Failed to submit leave request: ${error.response?.data?.detail || error.message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4 mt-4 p-4 bg-gray-50 rounded-lg">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Leave Type
          </label>
          <select
            value={formData.leave_type}
            onChange={(e) => setFormData({...formData, leave_type: e.target.value})}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            required
          >
            <option value="Annual">Annual Leave</option>
            <option value="Sick">Sick Leave</option>
            <option value="Unpaid">Unpaid Leave</option>
            <option value="Maternity">Maternity Leave</option>
            <option value="Paternity">Paternity Leave</option>
          </select>
        </div>
        
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Start Date
          </label>
          <input
            type="date"
            value={formData.start_date}
            onChange={(e) => setFormData({...formData, start_date: e.target.value})}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            min={new Date().toISOString().split('T')[0]}
            required
          />
        </div>
        
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            End Date
          </label>
          <input
            type="date"
            value={formData.end_date}
            onChange={(e) => setFormData({...formData, end_date: e.target.value})}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
            min={formData.start_date || new Date().toISOString().split('T')[0]}
            disabled={!formData.start_date}
            required
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">
          Reason for Leave
        </label>
        <textarea
          value={formData.reason}
          onChange={(e) => setFormData({...formData, reason: e.target.value})}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
          rows="3"
          placeholder="Please provide a reason for your leave request..."
          required
        />
      </div>

      <div className="flex justify-end space-x-3">
        <button
          type="button"
          onClick={() => {
            setFormData({
              leave_type: 'Annual',
              start_date: '',
              end_date: '',
              reason: ''
            });
          }}
          className="px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors"
          disabled={isSubmitting}
        >
          Clear
        </button>
        <button
          type="submit"
          className="bg-blue-500 hover:bg-blue-600 text-white px-6 py-2 rounded-lg transition-colors flex items-center"
          disabled={isSubmitting}
        >
          {isSubmitting ? (
            <>
              <svg className="animate-spin -ml-1 mr-2 h-4 w-4 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
              Submitting...
            </>
          ) : 'Submit Request'}
        </button>
      </div>
    </form>
  );
};

// AI-Powered Chatbot Component
const LeaveChatbot = ({ isOpen, onClose, token }) => {
  const [messages, setMessages] = useState([
    {
      id: 1,
      text: "Hi! I'm your AI Leave Assistant 🤖. Ask me anything about leave policies, balances, or requests!",
      sender: 'bot'
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { user } = useAuth();
  const navigate = useNavigate();
  
  // Get token from props or localStorage as fallback
  const authToken = token || localStorage.getItem('token');

  const handleSendMessage = async () => {
    if (!inputText.trim() || isLoading) return;

    const userMessage = {
      id: Date.now(),
      text: inputText,
      sender: 'user'
    };

    setMessages(prev => [...prev, userMessage]);
    setInputText('');
    setIsLoading(true);

    try {
      // Check if user is logged in
      if (!authToken) {
        console.error('No authentication token found');
        navigate('/login');
        return;
      }

      console.log('Sending message with token:', authToken?.substring(0, 10) + '...'); // Log partial token for security
      
      const response = await apiClient.post(
        '/chat',
        { message: inputText },
        {
          headers: {
            'Authorization': `Bearer ${authToken}`,
            'Content-Type': 'application/json'
          },
          withCredentials: true
        }
      );
      
      console.log('Chat response:', response.data); // Debug log

      // Extract the AI response (adjust based on your API response structure)
      const aiResponse = response.data.choices?.[0]?.message?.content || 
                        "I'm sorry, I couldn't process your request. Please try again later.";

      const botMessage = {
        id: Date.now() + 1,
        text: aiResponse,
        sender: 'bot'
      };
      
      setMessages(prev => [...prev, botMessage]);
    } catch (error) {
      console.error('Chat error:', error);
      const errorMessage = {
        id: Date.now() + 1,
        text: "I'm having trouble connecting to the chat service. Please try again later.",
        sender: 'bot'
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter') {
      handleSendMessage();
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed bottom-4 right-4 w-96 bg-gradient-to-br from-gray-50 to-gray-100 rounded-2xl shadow-2xl border border-gray-200 z-50 overflow-hidden transition-all duration-300 transform hover:shadow-xl">
      {/* Header with gradient */}
      <div className="bg-gradient-to-r from-blue-600 to-indigo-700 text-white p-4 flex justify-between items-center">
        <div className="flex items-center space-x-3">
          <div className="bg-white/20 p-2 rounded-full">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div>
            <h4 className="font-bold text-lg">TimeWise Assistant</h4>
            <p className="text-xs opacity-90">Your 24/7 HR Support</p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="text-white/80 hover:text-white p-1 rounded-full hover:bg-white/10 transition-colors"
        >
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clipRule="evenodd" />
          </svg>
        </button>
      </div>

      {/* Chat messages area */}
      <div className="h-96 overflow-y-auto p-4 space-y-4 bg-gradient-to-b from-white to-gray-50">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.sender === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-xs p-4 rounded-2xl text-sm relative ${
                message.sender === 'user'
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white rounded-br-none shadow-md'
                  : 'bg-white text-gray-800 rounded-tl-none shadow-sm border border-gray-100'
              }`}
            >
              {message.sender === 'bot' && (
                <div className="absolute -left-2 -top-2 bg-indigo-600 rounded-full p-1.5 shadow-md">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-white" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M11.3 1.046A1 1 0 0112 2v5h4a1 1 0 01.82 1.573l-7 10a1 1 0 01-1.64 0l-7-10A1 1 0 014 7h4V2a1 1 0 01.7-.954l2.6.8z" />
                  </svg>
                </div>
              )}
              {message.text}
              {message.sender === 'user' && (
                <div className="absolute -right-2 -bottom-2 bg-white rounded-full p-1">
                  <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4 text-blue-600" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z" clipRule="evenodd" />
                  </svg>
                </div>
              )}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex justify-start">
            <div className="bg-white p-3 rounded-2xl rounded-tl-none shadow-sm border border-gray-100">
              <div className="flex space-x-2">
                <div className="w-2 h-2 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: '0ms' }}></div>
                <div className="w-2 h-2 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: '150ms' }}></div>
                <div className="w-2 h-2 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: '300ms' }}></div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Input area */}
      <div className="p-4 border-t border-gray-200 bg-white">
        <div className="flex space-x-2 items-center">
          <div className="relative flex-1">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="Ask me about leave policies..."
              className="w-full pl-4 pr-12 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none text-sm transition-all duration-200"
              disabled={isLoading}
            />
            <div className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
              </svg>
            </div>
          </div>
          <button
            onClick={handleSendMessage}
            disabled={isLoading}
            className={`p-3 rounded-xl ${
              isLoading 
                ? 'bg-gray-200 text-gray-500 cursor-not-allowed' 
                : 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:opacity-90 transform hover:scale-105 transition-all duration-200 shadow-md'
            }`}
          >
            {isLoading ? (
              <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
              </svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-8.707l-3-3a1 1 0 00-1.414 1.414L10.586 9H7a1 1 0 100 2h3.586l-1.293 1.293a1 1 0 101.414 1.414l3-3a1 1 0 000-1.414z" clipRule="evenodd" />
              </svg>
            )}
          </button>
        </div>
        <p className="text-xs text-gray-400 mt-2 text-center">TimeWise Assistant v1.0</p>
      </div>
    </div>
  );
};

// Leave Management Component
const LeaveManagementContent = ({ employees: initialEmployees, onAdjustLeave }) => {
  const [employees, setEmployees] = useState(initialEmployees);
  const [isLoading, setIsLoading] = useState(false);
  
  // Update local employees state when initialEmployees prop changes
  useEffect(() => {
    setEmployees(initialEmployees);
  }, [initialEmployees]);
  
  // Handle leave adjustment
  const handleAdjustLeave = async (employeeId, adjustment, reason) => {
    if (!onAdjustLeave) return;
    
    setIsLoading(true);
    try {
      await onAdjustLeave(employeeId, adjustment, reason);
      
      // Update the local employees state to reflect the change
      setEmployees(prevEmployees => 
        prevEmployees.map(emp => 
          emp.id === employeeId 
            ? { 
                ...emp, 
                current_leave_balance: emp.current_leave_balance + parseFloat(adjustment) 
              } 
            : emp
        )
      );
    } catch (error) {
      console.error('Error in handleAdjustLeave:', error);
    } finally {
      setIsLoading(false);
    }
  };
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [adjustmentHistory, setAdjustmentHistory] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    fetchAdjustmentHistory();
  }, []);

  const fetchAdjustmentHistory = async () => {
    // Mock adjustment history - in real app would fetch from API
    const mockHistory = [
      {
        id: '1',
        employee_name: 'Amina Mahmoud',
        adjustment: 2.5,
        reason: 'Annual bonus leave',
        adjusted_by: 'HR Manager',
        date: '2025-01-08'
      },
      {
        id: '2', 
        employee_name: 'Youssef Ibrahim',
        adjustment: -1.0,
        reason: 'Sick leave taken',
        adjusted_by: 'HR Manager',
        date: '2025-01-07'
      }
    ];
    setAdjustmentHistory(mockHistory);
  };

  const filteredEmployees = employees.filter(emp => 
    emp.full_name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalLeaveBalance = employees.reduce((sum, emp) => sum + emp.current_leave_balance, 0);
  const avgLeaveBalance = employees.length > 0 ? (totalLeaveBalance / employees.length).toFixed(1) : 0;

  return (
    <div className="space-y-6">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl shadow-sm p-6">
          <div className="flex items-center">
            <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-lg flex items-center justify-center mr-4">
              <span className="text-xl">📊</span>
            </div>
            <div>
              <p className="text-sm font-medium text-gray-600">Total Leave Days</p>
              <p className="text-2xl font-bold text-gray-900">{totalLeaveBalance}</p>
            </div>
          </div>
        </div>
        
        <div className="bg-white rounded-xl shadow-sm p-6">
          <div className="flex items-center">
            <div className="w-12 h-12 bg-green-100 text-green-600 rounded-lg flex items-center justify-center mr-4">
              <span className="text-xl">📈</span>
            </div>
            <div>
              <p className="text-sm font-medium text-gray-600">Average Balance</p>
              <p className="text-2xl font-bold text-gray-900">{avgLeaveBalance}</p>
            </div>
          </div>
        </div>
        
        <div className="bg-white rounded-xl shadow-sm p-6">
          <div className="flex items-center">
            <div className="w-12 h-12 bg-purple-100 text-purple-600 rounded-lg flex items-center justify-center mr-4">
              <span className="text-xl">📝</span>
            </div>
            <div>
              <p className="text-sm font-medium text-gray-600">Recent Adjustments</p>
              <p className="text-2xl font-bold text-gray-900">{adjustmentHistory.length}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Employee Leave Balances */}
      <div className="bg-white rounded-xl shadow-sm">
        <div className="p-6 border-b border-gray-200">
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-semibold text-gray-800">Employee Leave Balances</h3>
            <div className="flex items-center space-x-4">
              <input
                type="text"
                placeholder="Search employees..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
            </div>
          </div>
        </div>
        
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Employee
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Department
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Current Balance
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Sick Days
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-200">
              {filteredEmployees.map((employee) => (
                <tr key={employee.id} className="hover:bg-gray-50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <div className="w-8 h-8 bg-blue-100 rounded-full flex items-center justify-center mr-3">
                        <span className="text-blue-600 font-medium text-sm">
                          {employee.full_name.split(' ').map(n => n[0]).join('')}
                        </span>
                      </div>
                      <div>
                        <div className="text-sm font-medium text-gray-900">{employee.full_name}</div>
                        <div className="text-sm text-gray-500">{employee.position}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                    {employee.department}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <p className="text-3xl font-bold text-gray-800">
                    {employee.current_leave_balance.toFixed(1)} days
                  </p>  
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center">
                      <span className="text-lg mr-2">💊</span>
                      <span className="text-sm text-gray-600">
                        {employee.sick_days_remaining}/3
                      </span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                    <button
                      onClick={() => setSelectedEmployee(employee)}
                      className="text-blue-600 hover:text-blue-900"
                    >
                      Adjust
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Adjustments */}
      <div className="bg-white rounded-xl shadow-sm">
        <div className="p-6 border-b border-gray-200">
          <h3 className="text-lg font-semibold text-gray-800">Recent Adjustments</h3>
        </div>
        
        <div className="p-6">
          <div className="space-y-4">
            {adjustmentHistory.map((adjustment) => (
              <div key={adjustment.id} className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
                <div className="flex items-center">
                  <div className={`w-8 h-8 rounded-full flex items-center justify-center mr-3 ${
                    adjustment.adjustment > 0 ? 'bg-green-100 text-green-600' : 'bg-red-100 text-red-600'
                  }`}>
                    <span className="text-sm font-bold">
                      {adjustment.adjustment > 0 ? '+' : ''}{adjustment.adjustment}
                    </span>
                  </div>
                  <div>
                    <div className="text-sm font-medium text-gray-900">{adjustment.employee_name}</div>
                    <div className="text-sm text-gray-500">{adjustment.reason}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm text-gray-900">{adjustment.adjusted_by}</div>
                  <div className="text-sm text-gray-500">{adjustment.date}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {selectedEmployee && (
        <EmployeeProfileModal
          employee={selectedEmployee}
          onClose={() => setSelectedEmployee(null)}
          onAdjustLeave={onAdjustLeave}
          userRole="hr"
        />
      )}
    </div>
  );
};

// Settings Component
const SettingsContent = ({ userRole }) => {
  const [settings, setSettings] = useState({
    autoLeaveReset: true,
    sickDaysPerYear: 3,
    maxLeaveBalance: 30,
    leaveAccrualRate: 2,
    emailNotifications: true,
    requireApproval: false
  });

  const [activeTab, setActiveTab] = useState('general');

  const handleSettingChange = (key, value) => {
    setSettings(prev => ({
      ...prev,
      [key]: value
    }));
    // In real app, would save to backend
    console.log(`Setting ${key} changed to ${value}`);
  };

  const renderGeneralSettings = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-sm font-medium text-gray-900">Auto Leave Reset</h4>
          <p className="text-sm text-gray-500">Automatically reset leave balances on January 1st</p>
        </div>
        <button
          onClick={() => handleSettingChange('autoLeaveReset', !settings.autoLeaveReset)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
            settings.autoLeaveReset ? 'bg-blue-600' : 'bg-gray-200'
          }`}
        >
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            settings.autoLeaveReset ? 'translate-x-6' : 'translate-x-1'
          }`} />
        </button>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-sm font-medium text-gray-900">Sick Days Per Year</h4>
          <p className="text-sm text-gray-500">Number of sick days allocated annually</p>
        </div>
        <input
          type="number"
          value={settings.sickDaysPerYear}
          onChange={(e) => handleSettingChange('sickDaysPerYear', parseInt(e.target.value))}
          className="w-20 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
          min="0"
          max="10"
        />
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-sm font-medium text-gray-900">Maximum Leave Balance</h4>
          <p className="text-sm text-gray-500">Maximum number of leave days an employee can accumulate</p>
        </div>
        <input
          type="number"
          value={settings.maxLeaveBalance}
          onChange={(e) => handleSettingChange('maxLeaveBalance', parseFloat(e.target.value))}
          className="w-24 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
          min="0"
          step="0.5"
        />
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-sm font-medium text-gray-900">Leave Accrual Rate</h4>
          <p className="text-sm text-gray-500">Days earned per month worked</p>
        </div>
        <input
          type="number"
          value={settings.leaveAccrualRate}
          onChange={(e) => handleSettingChange('leaveAccrualRate', parseFloat(e.target.value))}
          className="w-24 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
          min="0"
          step="0.1"
        />
      </div>
    </div>
  );

  const renderNotificationSettings = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-sm font-medium text-gray-900">Email Notifications</h4>
          <p className="text-sm text-gray-500">Send email notifications for leave adjustments</p>
        </div>
        <button
          onClick={() => handleSettingChange('emailNotifications', !settings.emailNotifications)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
            settings.emailNotifications ? 'bg-blue-600' : 'bg-gray-200'
          }`}
        >
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            settings.emailNotifications ? 'translate-x-6' : 'translate-x-1'
          }`} />
        </button>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-sm font-medium text-gray-900">Require Approval</h4>
          <p className="text-sm text-gray-500">Require manager approval for leave requests</p>
        </div>
        <button
          onClick={() => handleSettingChange('requireApproval', !settings.requireApproval)}
          className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
            settings.requireApproval ? 'bg-blue-600' : 'bg-gray-200'
          }`}
        >
          <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
            settings.requireApproval ? 'translate-x-6' : 'translate-x-1'
          }`} />
        </button>
      </div>
    </div>
  );

  const settingsTabs = [
    { id: 'general', label: 'General', icon: '⚙️' },
    { id: 'notifications', label: 'Notifications', icon: '🔔' },
    { id: 'security', label: 'Security', icon: '🔒' },
    { id: 'backup', label: 'Backup', icon: '💾' }
  ];

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl shadow-sm">
        <div className="border-b border-gray-200">
          <nav className="flex space-x-8 px-6" aria-label="Tabs">
            {settingsTabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`py-4 px-1 border-b-2 font-medium text-sm flex items-center space-x-2 ${
                  activeTab === tab.id
                    ? 'border-blue-500 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }`}
              >
                <span>{tab.icon}</span>
                <span>{tab.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="p-6">
          {activeTab === 'general' && renderGeneralSettings()}
          {activeTab === 'notifications' && renderNotificationSettings()}
          {activeTab === 'security' && (
            <div className="max-w-md mx-auto">
              <h2 className="text-xl font-semibold text-gray-800 mb-6">Change Password</h2>
              <form onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.target);
                const currentPassword = formData.get('currentPassword');
                const newPassword = formData.get('newPassword');
                const confirmPassword = formData.get('confirmPassword');

                if (newPassword !== confirmPassword) {
                  alert('New passwords do not match');
                  return;
                }

                try {
                  const token = localStorage.getItem('token');
                  await apiClient.post(
                    `${process.env.REACT_APP_BACKEND_URL}/api/auth/change-password`,
                    { current_password: currentPassword, new_password: newPassword },
                    {
                      headers: {
                        'Authorization': `Bearer ${token}`,
                        'Content-Type': 'application/json',
                      },
                    }
                  );
                  alert('Password changed successfully!');
                  e.target.reset();
                } catch (error) {
                  console.error('Error changing password:', error);
                  const errorMessage = error.response?.data?.detail || 'Failed to change password';
                  alert(`Error: ${errorMessage}`);
                }
              }} className="space-y-6">
                <div>
                  <label htmlFor="currentPassword" className="block text-sm font-medium text-gray-700 mb-1">
                    Current Password
                  </label>
                  <input
                    id="currentPassword"
                    name="currentPassword"
                    type="password"
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Enter current password"
                  />
                </div>
                <div>
                  <label htmlFor="newPassword" className="block text-sm font-medium text-gray-700 mb-1">
                    New Password
                  </label>
                  <input
                    id="newPassword"
                    name="newPassword"
                    type="password"
                    required
                    minLength={8}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Enter new password"
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Password must be at least 8 characters long
                  </p>
                </div>
                <div>
                  <label htmlFor="confirmPassword" className="block text-sm font-medium text-gray-700 mb-1">
                    Confirm New Password
                  </label>
                  <input
                    id="confirmPassword"
                    name="confirmPassword"
                    type="password"
                    required
                    className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                    placeholder="Confirm new password"
                  />
                </div>
                <div>
                  <button
                    type="submit"
                    className="w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
                  >
                    Change Password
                  </button>
                </div>
              </form>
            </div>
          )}
          {activeTab === 'backup' && (
            <div className="text-center py-8">
              <div className="text-4xl mb-4">💾</div>
              <h3 className="text-lg font-medium text-gray-900 mb-2">Backup & Export</h3>
              <p className="text-gray-500">Data backup and export functionality coming soon...</p>
            </div>
          )}
        </div>
      </div>

      {userRole === 'admin' && (
        <div className="bg-white rounded-xl shadow-sm p-6">
          <h3 className="text-lg font-semibold text-gray-800 mb-4">System Information</h3>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-gray-600">System Version</p>
              <p className="font-medium">WaQteK v1.0.0</p>
            </div>
            <div>
              <p className="text-gray-600">Last Backup</p>
              <p className="font-medium">2025-01-08 03:00 AM</p>
            </div>
            <div>
              <p className="text-gray-600">Database Size</p>
              <p className="font-medium">45.2 MB</p>
            </div>
            <div>
              <p className="text-gray-600">Active Users</p>
              <p className="font-medium">16 users</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Stats Card Component
const StatsCard = ({ title, value, icon, color = 'blue', onClick }) => {
  const colorClasses = {
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-green-50 text-green-600',
    purple: 'bg-purple-50 text-purple-600',
    orange: 'bg-orange-50 text-orange-600',
    'blue-clickable': 'bg-blue-50 text-blue-600 hover:bg-blue-100 cursor-pointer transition-colors',
    'green-clickable': 'bg-green-50 text-green-600 hover:bg-green-100 cursor-pointer transition-colors',
    'purple-clickable': 'bg-purple-50 text-purple-600 hover:bg-purple-100 cursor-pointer transition-colors',
    'orange-clickable': 'bg-orange-50 text-orange-600 hover:bg-orange-100 cursor-pointer transition-colors'
  };

  const cardClasses = `bg-white rounded-xl shadow-sm p-6 ${onClick ? 'cursor-pointer hover:shadow-md transition-shadow' : ''}`;
  const iconClasses = `w-12 h-12 ${onClick ? colorClasses[`${color}-clickable`] : colorClasses[color]} rounded-lg flex items-center justify-center mr-4`;

  return (
    <div className={cardClasses} onClick={onClick}>
      <div className="flex items-center">
        <div className={iconClasses}>
          <span className="text-xl">{icon}</span>
        </div>
        <div>
          <p className="text-sm font-medium text-gray-600">{title}</p>
          <p className="text-2xl font-bold text-gray-900">{value}</p>
        </div>
      </div>
    </div>
  );
};

// Pending Requests Modal Component
const PendingRequestsModal = ({ isOpen, onClose, requests = [], onApprove, onReject }) => {
  if (!isOpen) return null;

  const handleApprove = (requestId) => {
    if (window.confirm('Are you sure you want to approve this leave request?')) {
      onApprove(requestId);
    }
  };

  const handleReject = (requestId) => {
    onReject(requestId);
  };

  const displayRequests = requests;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-800">Pending Leave Requests</h2>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600 text-2xl"
              aria-label="Close"
            >
              &times;
            </button>
          </div>
          
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Employee</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Leave Type</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Start Date</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">End Date</th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">Actions</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {displayRequests.map((request) => (
                  <tr key={request.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900">{request.employee}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{request.type}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{request.startDate}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">{request.endDate}</td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                      <span className="px-2 inline-flex text-xs leading-5 font-semibold rounded-full bg-yellow-100 text-yellow-800">
                        {request.status}
                      </span>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                      <button
                        onClick={() => handleApprove(request.id)}
                        className="text-green-600 hover:text-green-900 mr-4"
                      >
                        Approve
                      </button>
                      <button
                        onClick={() => handleReject(request.id)}
                        className="text-red-600 hover:text-red-900"
                      >
                        Reject
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          
          <div className="mt-6 flex justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// Login Component
const Login = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const result = await login(email, password);
    
    if (result.success) {
      navigate('/dashboard');
    } else {
      setError(result.error);
    }
    
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-900 via-purple-900 to-indigo-900 flex items-center justify-center">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-2xl p-8">
        <div className="text-center mb-8">
          <div className="mx-auto w-24 h-24 bg-gradient-to-br from-blue-500 to-purple-600 rounded-xl flex items-center justify-center mb-4">
            <span className="text-white text-3xl font-bold">🕒</span>
          </div>
          <h1 className="text-3xl font-bold text-gray-800">WaQteK</h1>
          <p className="text-gray-600 text-lg">وقتك - Your Time</p>
          <p className="text-gray-500 mt-2">HR Management System</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors"
              placeholder="Enter your email"
              required
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-colors"
              placeholder="Enter your password"
              required
            />
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-gradient-to-r from-blue-500 to-purple-600 text-white py-3 rounded-lg font-semibold hover:from-blue-600 hover:to-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 transform hover:scale-105"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-8 text-center">
          <div className="bg-gray-50 rounded-lg p-4 text-sm text-gray-600">
            <p className="font-semibold mb-2">Demo Credentials:</p>
            <div className="space-y-1">
              <p>Admin: admin@waqtek.com / admin123</p>
              <p>HR: hr1@waqtek.com / hr123</p>
              <p>Manager: manager1@waqtek.com / manager123</p>
              <p>Employee: emp1@waqtek.com / emp123</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// Dashboard Component with Sidebar Layout
const Dashboard = () => {
  const { user } = useAuth();
  const [currentPage, setCurrentPage] = useState(user.role === 'employee' ? 'leave-balance' : 'dashboard');
  const [employees, setEmployees] = useState([]);
  const [currentEmployee, setCurrentEmployee] = useState(null);
  const [selectedEmployee, setSelectedEmployee] = useState(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showChatbot, setShowChatbot] = useState(false);
  const [showPendingRequests, setShowPendingRequests] = useState(false);
  const [pendingRequests, setPendingRequests] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (user.role === 'hr' || user.role === 'admin' || user.role === 'manager') {
      fetchEmployees();
      fetchCurrentEmployeeData(); // Also fetch current employee data for admins/HR/managers
    } else if (user.role === 'employee') {
      fetchCurrentEmployeeData();
    } else {
      setLoading(false);
    }
  }, [user.role]);

  const fetchPendingRequests = async () => {
    try {
      const token = localStorage.getItem('token');
      console.log('Fetching pending leave requests...');
      const response = await apiClient.get('/leave-requests', {
        params: { status: 'pending' },
        headers: { Authorization: `Bearer ${token}` }
      });
      
      console.log('Pending leave requests:', response.data);
      // Map the backend response to the expected frontend format
      const formattedRequests = response.data.map(request => ({
        id: request.id,
        employee: request.employee_name,
        type: request.leave_type,
        startDate: new Date(request.start_date).toISOString().split('T')[0],
        endDate: new Date(request.end_date).toISOString().split('T')[0],
        status: request.status,
        reason: request.reason,
        originalData: request // Keep original data for reference
      }));
      
      setPendingRequests(formattedRequests);
      return formattedRequests;
    } catch (error) {
      console.error('Error fetching pending requests:', error);
      if (error.response) {
        console.error('Response data:', error.response.data);
        console.error('Response status:', error.response.status);
      }
      setPendingRequests([]);
      return [];
    }
  };

  const fetchEmployees = async () => {
    try {
      const token = localStorage.getItem('token');
      console.log('Fetching employees from: /employees');
      const response = await apiClient.get('/employees', {
        headers: { Authorization: `Bearer ${token}` }
      });
      console.log('Employees data:', response.data);
      setEmployees(response.data);
      
      // Fetch pending requests
      await fetchPendingRequests();
    } catch (error) {
      console.error('Error fetching employees:', error);
      if (error.response) {
        console.error('Response data:', error.response.data);
        console.error('Response status:', error.response.status);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleApproveRequest = async (requestId) => {
    try {
      const token = localStorage.getItem('token');
      const request = pendingRequests.find(req => req.id === requestId);
      
      if (!request) {
        throw new Error('Leave request not found');
      }
      
      console.log('Approving request:', requestId);
      const url = `/leave-requests/${requestId}`;
      console.log('Sending to:', url);
      
      // Show loading state
      setLoading(true);
      
      // Update the leave request status
      const response = await apiClient.put(
        url,
        { 
          status: 'approved',
          comments: 'Approved by HR'
        },
        { 
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          } 
        }
      );
      
      console.log('Approve response:', response);
      
      // Update the UI immediately
      setPendingRequests(prev => prev.filter(req => req.id !== requestId));
      
      // Refresh data in the background
      Promise.all([
        fetchEmployees(),
        currentEmployee ? fetchCurrentEmployeeData() : Promise.resolve()
      ]).catch(console.error);
      
      alert('Leave request approved successfully!');
    } catch (error) {
      console.error('Error approving request:', error);
      alert(`Failed to approve leave request: ${error.response?.data?.detail || error.message}`);
    } finally {
      setLoading(false);
    }
  };
  
  const handleRejectRequest = async (requestId) => {
    try {
      const token = localStorage.getItem('token');
      const request = pendingRequests.find(req => req.id === requestId);
      
      if (!request) {
        throw new Error('Leave request not found');
      }
      
      const reason = window.prompt('Please enter the reason for rejection:');
      if (!reason) return; // User cancelled
      
      console.log('Rejecting request:', requestId);
      const url = `/leave-requests/${requestId}`;
      
      // Show loading state
      setLoading(true);
      
      // Update the leave request status
      const response = await apiClient.put(
        url,
        { 
          status: 'rejected',
          comments: reason
        },
        { 
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          } 
        }
      );
      
      console.log('Reject response:', response);
      
      // Update the UI immediately
      setPendingRequests(prev => prev.filter(req => req.id !== requestId));
      
      // Refresh data in the background
      Promise.all([
        fetchEmployees(),
        currentEmployee ? fetchCurrentEmployeeData() : Promise.resolve()
      ]).catch(console.error);
      
      alert('Leave request rejected successfully!');
    } catch (error) {
      console.error('Error rejecting request:', error);
      alert(`Failed to reject leave request: ${error.response?.data?.detail || error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const fetchCurrentEmployeeData = async () => {
    console.log('[DEBUG] Starting fetchCurrentEmployeeData...');
    let userResponse;
    let userEmail;
    
    try {
      const token = localStorage.getItem('token');
      console.log('[DEBUG] Retrieved token from localStorage');
      
      if (!token) {
        const error = new Error('No authentication token found in localStorage');
        console.error('[ERROR]', error.message);
        throw error;
      }
      
      // Set the authorization header for all requests
      apiClient.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      
      console.log('[DEBUG] Fetching current user data from /auth/me...');
      
      try {
        // First, get the current user's data from the auth/me endpoint
        userResponse = await apiClient.get('/auth/me');
        
        console.log('[DEBUG] Auth/me response:', {
          status: userResponse.status,
          data: userResponse.data
        });
        
        if (!userResponse?.data) {
          const error = new Error('No data received from auth/me endpoint');
          console.error('[ERROR]', error.message);
          throw error;
        }
        
        userEmail = userResponse.data.email?.toLowerCase();
        if (!userEmail) {
          throw new Error('Email not found in user data');
        }
        
        console.log('Authenticated user email:', userEmail);
        
        // Default leave balance values
        let leaveBalanceData = {
          current_leave_balance: 0,
          sick_days_used: 0,
          sick_days_remaining: 3 // Default value from backend
        };
        
        // Check if user has elevated access (admin, hr, manager)
        const hasElevatedAccess = ['admin', 'hr', 'manager'].includes(
          userResponse.data.role?.toLowerCase()
        );
        
        if (hasElevatedAccess) {
          try {
            console.log('[DEBUG] User has elevated access, fetching full employee profile');
            const employeeResponse = await apiClient.get('/employees/me', {
              params: { include_leave_balance: true }
            });
            
            if (employeeResponse.data) {
              console.log('[DEBUG] Successfully fetched full employee profile');
              setCurrentEmployee({
                ...employeeResponse.data,
                current_leave_balance: employeeResponse.data.current_leave_balance || 0,
                sick_days_used: employeeResponse.data.sick_days_used || 0,
                sick_days_remaining: employeeResponse.data.sick_days_remaining || 3
              });
              return;
            }
          } catch (elevatedError) {
            console.warn('[WARN] Could not fetch elevated employee data, falling back to basic data:', elevatedError.message);
            // Continue to set basic user data
          }
        }
        
        // For non-elevated users or if elevated fetch failed, try to fetch just the leave balance
        try {
          console.log('[DEBUG] Trying to fetch leave balance for the current user');
          const leaveResponse = await apiClient.get('/me/leave-balance');
          if (leaveResponse.data) {
            console.log('[DEBUG] Successfully fetched leave balance:', leaveResponse.data);
            leaveBalanceData = {
              current_leave_balance: parseFloat(leaveResponse.data.current_leave_balance) || 0,
              sick_days_used: parseInt(leaveResponse.data.sick_days_used) || 0,
              sick_days_remaining: 3 - (parseInt(leaveResponse.data.sick_days_used) || 0)
            };
          }
        } catch (leaveError) {
          console.warn('[WARN] Could not fetch leave balance, using default values:', leaveError.message);
          if (leaveError.response) {
            console.warn('Leave balance error response:', {
              status: leaveError.response.status,
              data: leaveError.response.data
            });
          }
        }
        
        // For non-elevated users or if all else fails, use basic user data with any leave balance we could get
        console.log('[DEBUG] Using basic user data with leave balance');
        setCurrentEmployee({
          id: userResponse.data.id || null,
          full_name: userResponse.data.name || 'Employee User',
          email: userEmail,
          department: userResponse.data.department || 'N/A',
          position: userResponse.data.role || 'Employee',
          current_leave_balance: leaveBalanceData.current_leave_balance,
          sick_days_used: leaveBalanceData.sick_days_used,
          sick_days_remaining: leaveBalanceData.sick_days_remaining,
          ...(userResponse.data.employee_data || {})
        });
      } catch (meError) {
        console.error('[ERROR] Failed to fetch user data:', meError.message);
        if (meError.response) {
          console.error('Response error:', {
            status: meError.response.status,
            statusText: meError.response.statusText,
            data: meError.response.data
          });
        }
        throw meError;
      }
      
    } catch (error) {
      console.error('Error in fetchCurrentEmployeeData:', error);
      console.error('Response data:', error.response?.data);
      console.error('Response status:', error.response?.status);
      
      // If we have a 401, the token might be invalid/expired
      if (error.response?.status === 401) {
        console.log('Authentication error, logging out...');
        localStorage.removeItem('token');
        window.location.href = '/login';
        return;
      }
      
      // Set a default employee object to prevent UI errors
      setCurrentEmployee({
        id: null,
        full_name: 'Unknown User',
        email: '',
        department: 'N/A',
        position: 'Employee',
        current_leave_balance: 0,
        sick_days_used: 0,
        sick_days_remaining: 3
      });
    } finally {
      setLoading(false);
    }
  };

  const adjustLeaveBalance = async (employeeId, adjustment, reason) => {
    try {
      console.log('Adjusting leave balance for employee:', employeeId, 'Adjustment:', adjustment, 'Reason:', reason);
      
      // Convert adjustment to a number and validate
      const adjustmentValue = parseFloat(adjustment);
      if (isNaN(adjustmentValue)) {
        console.error('Invalid adjustment value:', adjustment);
        return { success: false, error: 'Please enter a valid number for the adjustment' };
      }
      
      // Make the API call
      const response = await apiClient.post(
        `/leave/adjust/${employeeId}`,
        {
          adjustment: adjustmentValue,
          reason: reason
        }
      );
      
      console.log('Adjustment response:', response.data);
      
      // Show success message
      alert(`Leave balance adjusted successfully! New balance: ${response.data.new_balance} days`);
      
      // Update the employees list with the new balance
      setEmployees(prevEmployees => 
        prevEmployees.map(emp => 
          emp.id === employeeId 
            ? { ...emp, current_leave_balance: response.data.new_balance }
            : emp
        )
      );
      
      // Also update currentEmployee if it's the one being modified
      if (currentEmployee?.id === employeeId) {
        setCurrentEmployee(prev => ({
          ...prev,
          current_leave_balance: response.data.new_balance
        }));
      }
      
      return { success: true, data: response.data };
    } catch (error) {
      console.error('Error adjusting leave balance:', error);
      
      let errorMessage = 'Failed to adjust leave balance';
      
      if (error.response) {
        // The request was made and the server responded with a status code
        // that falls out of the range of 2xx
        console.error('Response error:', error.response.data);
        if (error.response.data && error.response.data.detail) {
          errorMessage = error.response.data.detail;
        } else if (error.response.data && error.response.data.message) {
          errorMessage = error.response.data.message;
        }
      } else if (error.request) {
        // The request was made but no response was received
        console.error('No response received:', error.request);
        errorMessage = 'No response from server';
      } else {
        // Something happened in setting up the request that triggered an Error
        console.error('Error message:', error.message);
        errorMessage = error.message || 'An unknown error occurred';
      }
      
      alert(`Error: ${errorMessage}`);
      throw error; // Re-throw to allow handling in the calling function
    }
  };

  const renderContent = () => {
    if (loading) {
      return <div className="text-center py-8">Loading...</div>;
    }

    // Employee-specific content
    if (user.role === 'employee') {
      switch (currentPage) {
        case 'leave-balance':
          return (
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <h2 className="text-2xl font-bold text-gray-800">My Leave Balance</h2>
                <button
                  onClick={() => setShowChatbot(!showChatbot)}
                  className="bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded-lg transition-colors flex items-center"
                >
                  💬 Leave Assistant
                </button>
              </div>
              <EmployeeLeaveBalanceContent currentEmployee={currentEmployee} />
            </div>
          );
        
        case 'request-leave':
          return (
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <h2 className="text-2xl font-bold text-gray-800">Request Leave</h2>
                <button
                  onClick={() => setShowChatbot(!showChatbot)}
                  className="bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded-lg transition-colors flex items-center"
                >
                  💬 Leave Assistant
                </button>
              </div>
              <EmployeeRequestLeaveContent currentEmployee={currentEmployee} />
            </div>
          );
          
        case 'settings':
          return (
            <div className="space-y-6">
              <h2 className="text-2xl font-bold text-gray-800">Settings</h2>
              <SettingsContent userRole={user.role} />
            </div>
          );
        
        default:
          return <div>Page not found</div>;
      }
    }

    // Admin/HR/Manager content (original functionality)
    switch (currentPage) {
      case 'dashboard':
        return (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-bold text-gray-800">Dashboard</h2>
              {currentEmployee && <LeaveBalanceCard currentEmployee={currentEmployee} />}
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <StatsCard 
                title="Total Employees" 
                value={employees.length} 
                icon="👥" 
                color="blue" 
              />
              <StatsCard 
                title="Active Users" 
                value={employees.filter(e => e.current_leave_balance >= 0).length} 
                icon="✅" 
                color="green" 
              />
              <StatsCard 
                title="Departments" 
                value={new Set(employees.map(e => e.department)).size} 
                icon="🏢" 
                color="purple" 
              />
              <StatsCard 
                title="Pending Requests" 
                value={pendingRequests.length} 
                icon="⏳" 
                color="orange"
                onClick={() => setShowPendingRequests(true)}
              />
            </div>
            
            {(user.role === 'hr' || user.role === 'admin') && (
              <EmployeeTable 
                employees={employees} 
                onEmployeeClick={setSelectedEmployee}
                onAddEmployee={() => setShowAddForm(true)}
              />
            )}
          </div>
        );
      
      case 'employees':
        return (
          <div className="space-y-6">
            <div className="flex justify-between items-center">
              <h2 className="text-2xl font-bold text-gray-800">Employees</h2>
            </div>
            
            <EmployeeTable 
              employees={employees} 
              onEmployeeClick={setSelectedEmployee}
              onAddEmployee={() => setShowAddForm(true)}
            />
          </div>
        );
        
      case 'leave':
        return (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold text-gray-800">Leave Management</h2>
            <LeaveManagementContent 
              employees={employees} 
              onAdjustLeave={adjustLeaveBalance}
            />
          </div>
        );
        
      case 'settings':
        return (
          <div className="space-y-6">
            <h2 className="text-2xl font-bold text-gray-800">Settings</h2>
            <SettingsContent userRole={user.role} />
          </div>
        );
        
      default:
        return <div>Page not found</div>;
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Sidebar currentPage={currentPage} setCurrentPage={setCurrentPage} userRole={user.role} />
      
      <div className="ml-55 p-8">
        {renderContent()}
      </div>

      {/* Chatbot - only show for employees */}
      {user.role === 'employee' && (
        <LeaveChatbot 
          isOpen={showChatbot} 
          onClose={() => setShowChatbot(false)} 
          token={localStorage.getItem('token')}
        />
      )}

      {selectedEmployee && (
        <EmployeeProfileModal
          employee={selectedEmployee}
          onClose={() => setSelectedEmployee(null)}
          onAdjustLeave={adjustLeaveBalance}
          userRole={user.role}
        />
      )}

      {showAddForm && (
        <AddEmployeeForm 
          onClose={() => setShowAddForm(false)} 
          onSuccess={() => {
            setShowAddForm(false);
            fetchEmployees();
          }} 
        />
      )}

      <PendingRequestsModal 
        isOpen={showPendingRequests}
        onClose={() => setShowPendingRequests(false)}
        requests={pendingRequests}
        onApprove={handleApproveRequest}
        onReject={handleRejectRequest}
      />
    </div>
  );
};

// Employee Profile Modal
const EmployeeProfileModal = ({ employee, onClose, onAdjustLeave, userRole }) => {
  const [reason, setReason] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Initialize currentBalance when the employee prop changes
  useEffect(() => {
    setCurrentBalance(employee.current_leave_balance);
  }, [employee]);

  // Add keyboard event listener for Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    // Add event listener when component mounts
    window.addEventListener('keydown', handleKeyDown);

    // Clean up event listener when component unmounts
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const [currentBalance, setCurrentBalance] = useState(employee.current_leave_balance);

  const handleAdjustment = async (adjustment) => {
    if (userRole !== 'hr' && userRole !== 'admin') {
      alert('Only HR personnel can adjust leave balances');
      return;
    }
    
    if (!reason.trim()) {
      alert('Please provide a reason for the adjustment');
      return;
    }
    
    setIsLoading(true);
    try {
      // Calculate the new balance immediately for instant UI update
      const newBalance = currentBalance + parseFloat(adjustment);
      setCurrentBalance(newBalance);
      
      // Call the API to update the balance
      await onAdjustLeave(employee.id, adjustment, reason);
      
      setReason('');
      setCustomAmount('');
    } catch (error) {
      // If there's an error, revert to the previous balance
      setCurrentBalance(employee.current_leave_balance);
      console.error('Error adjusting leave balance:', error);
      alert('Failed to update leave balance. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCustomAdjustment = () => {
    const amount = parseFloat(customAmount);
    if (isNaN(amount) || amount === 0) {
      alert('Please enter a valid amount');
      return;
    }
    
    // Update the balance immediately for the UI
    setCurrentBalance(prev => prev + amount);
    if (Math.abs(amount) > 5) {
      alert('Adjustment amount cannot exceed 5 days');
      return;
    }
    handleAdjustment(amount);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-800">Employee Profile</h2>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600"
            >
              ✕
            </button>
          </div>

          <div className="space-y-6">
            <div className="bg-gray-50 rounded-lg p-4">
              <h3 className="text-lg font-semibold text-gray-800 mb-2">{employee.full_name}</h3>
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-gray-600">Email</p>
                  <p className="font-medium">{employee.email}</p>
                </div>
                <div>
                  <p className="text-gray-600">Department</p>
                  <p className="font-medium">{employee.department}</p>
                </div>
                <div>
                  <p className="text-gray-600">Position</p>
                  <p className="font-medium">{employee.position}</p>
                </div>
                <div>
                  <p className="text-gray-600">Phone</p>
                  <p className="font-medium">{employee.phone_number}</p>
                </div>
              </div>
            </div>

            <div className="bg-blue-50 rounded-lg p-6">
              <h3 className="text-xl font-semibold text-blue-800 mb-2">Current Leave Balance</h3>
              <p className="text-4xl font-bold text-blue-600">{currentBalance.toFixed(1)} days</p>
            </div>

            <div className="bg-green-50 rounded-lg p-4">
              <h3 className="text-lg font-semibold text-green-800 mb-2">Sick Days Status</h3>
              <div className="flex items-center space-x-2">
                <span className="text-2xl">💊</span>
                <span className="text-lg font-medium text-green-600">
                  {employee.sick_days_remaining}/3 remaining
                </span>
              </div>
            </div>

            {(userRole === 'hr' || userRole === 'admin') && (
              <div className="bg-white border rounded-lg p-4">
                <h3 className="text-lg font-semibold text-gray-800 mb-4">Adjust Leave Balance</h3>
                
                <div className="mb-4">
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Reason for adjustment
                  </label>
                  <input
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Enter reason..."
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  />
                </div>

                <div className="space-y-4">
                  <div>
                    <p className="text-sm font-medium text-gray-700 mb-2">Quick Adjustments:</p>
                    <div className="flex space-x-2">
                      <button
                        onClick={() => handleAdjustment(0.5)}
                        disabled={isLoading}
                        className={`px-4 py-2 ${isLoading ? 'bg-gray-200 text-gray-500 cursor-not-allowed' : 'bg-green-100 text-green-700 hover:bg-green-200'} rounded-lg transition-colors`}
                      >
                        {isLoading ? 'Updating...' : '+0.5'}
                      </button>
                      <button
                        onClick={() => handleAdjustment(1)}
                        disabled={isLoading}
                        className={`px-4 py-2 ${isLoading ? 'bg-gray-200 text-gray-500 cursor-not-allowed' : 'bg-green-100 text-green-700 hover:bg-green-200'} rounded-lg transition-colors`}
                      >
                        {isLoading ? 'Updating...' : '+1'}
                      </button>
                      <button
                        onClick={() => handleAdjustment(-0.5)}
                        disabled={isLoading}
                        className={`px-4 py-2 ${isLoading ? 'bg-gray-200 text-gray-500 cursor-not-allowed' : 'bg-red-100 text-red-700 hover:bg-red-200'} rounded-lg transition-colors`}
                      >
                        {isLoading ? 'Updating...' : '-0.5'}
                      </button>
                      <button
                        onClick={() => handleAdjustment(-1)}
                        disabled={isLoading}
                        className={`px-4 py-2 ${isLoading ? 'bg-gray-200 text-gray-500 cursor-not-allowed' : 'bg-red-100 text-red-700 hover:bg-red-200'} rounded-lg transition-colors`}
                      >
                        {isLoading ? 'Updating...' : '-1'}
                      </button>
                    </div>
                  </div>

                  <div>
                    <p className="text-sm font-medium text-gray-700 mb-2">Custom Adjustment:</p>
                    <div className="flex space-x-2">
                      <input
                        type="number"
                        value={customAmount}
                        onChange={(e) => setCustomAmount(e.target.value)}
                        placeholder="e.g., 2.3 or -1.6"
                        className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                        step="0.1"
                        min="-5"
                        max="5"
                      />
                      <button
                        onClick={handleCustomAdjustment}
                        className="bg-blue-500 text-white py-2 px-4 rounded-lg hover:bg-blue-600 transition-colors font-medium"
                      >
                        Apply
                      </button>
                    </div>
                    <p className="text-xs text-gray-500 mt-1">Range: -5.0 to +5.0 days (decimals allowed)</p>
                  </div>
                </div>
              </div>
            )}

            {userRole === 'manager' && (
              <div className="bg-yellow-50 rounded-lg p-4">
                <p className="text-sm text-yellow-800">
                  👁️ <strong>View Only:</strong> As a Manager, you can view employee information but cannot make leave adjustments. 
                  Only HR personnel can adjust leave balances.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// Add Employee Form
const AddEmployeeForm = ({ onClose, onSuccess }) => {
  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    department: 'IT',
    position: '',
    hire_date: '',
    phone_number: '',
    initial_leave_balance: 20,
    password: '',
    role: 'employee'
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const token = localStorage.getItem('token');
      await apiClient.post('/employees', formData, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      onSuccess();
    } catch (error) {
      setError(error.response?.data?.detail || 'Error creating employee');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-2xl font-bold text-gray-800">Add New Employee</h2>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-600"
            >
              ✕
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={formData.full_name}
                  onChange={(e) => setFormData({...formData, full_name: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({...formData, email: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Department *
                </label>
                <select
                  value={formData.department}
                  onChange={(e) => setFormData({...formData, department: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  required
                >
                  <option value="IT">IT</option>
                  <option value="HR">HR</option>
                  <option value="Finance">Finance</option>
                  <option value="Marketing">Marketing</option>
                  <option value="Operations">Operations</option>
                  <option value="Sales">Sales</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Position *
                </label>
                <input
                  type="text"
                  value={formData.position}
                  onChange={(e) => setFormData({...formData, position: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Hire Date *
                </label>
                <input
                  type="date"
                  value={formData.hire_date}
                  onChange={(e) => setFormData({...formData, hire_date: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  value={formData.phone_number}
                  onChange={(e) => setFormData({...formData, phone_number: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Initial Leave Balance
                </label>
                <input
                  type="number"
                  value={formData.initial_leave_balance}
                  onChange={(e) => {
                    const value = e.target.value;
                    // Allow empty string or valid numbers
                    if (value === '' || /^\d*\.?\d*$/.test(value)) {
                      setFormData({...formData, initial_leave_balance: value === '' ? '' : parseFloat(value)});
                    }
                  }}
                  onBlur={(e) => {
                    // Ensure we have a valid number on blur
                    const value = parseFloat(e.target.value);
                    if (isNaN(value) || value < 0) {
                      setFormData({...formData, initial_leave_balance: 0});
                    } else {
                      // Round to 2 decimal places
                      setFormData({...formData, initial_leave_balance: Math.round(value * 100) / 100});
                    }
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  min="0"
                  step="0.01"
                  placeholder="e.g., 13.82 or 20"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Role *
                </label>
                <select
                  value={formData.role}
                  onChange={(e) => setFormData({...formData, role: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  required
                >
                  <option value="employee">Employee</option>
                  <option value="manager">Manager</option>
                </select>
              </div>

              <div className="col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Password *
                </label>
                <input
                  type="password"
                  value={formData.password}
                  onChange={(e) => setFormData({...formData, password: e.target.value})}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  required
                />
              </div>
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-lg">
                {error}
              </div>
            )}

            <div className="flex justify-end space-x-3 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {loading ? 'Creating...' : 'Create Employee'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

// Unauthorized Component
const Unauthorized = () => {
  return (
    <div className="min-h-screen bg-red-50 flex items-center justify-center">
      <div className="text-center">
        <div className="text-6xl mb-4">🚫</div>
        <h1 className="text-3xl font-bold text-red-600 mb-2">Access Denied</h1>
        <p className="text-red-500">You don't have permission to access this page.</p>
      </div>
    </div>
  );
};

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/unauthorized" element={<Unauthorized />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;