import React, { useState, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate, Link } from 'react-router-dom';

const Register: React.FC = () => {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [formError, setFormError] = useState('');
  
  const { register, loading, error } = useAuth();
  const navigate = useNavigate();

  const passwordRequirements = useMemo(() => ({
    minLength: password.length >= 8,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSpecialChar: /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password),
  }), [password]);

  const isPasswordValid = Object.values(passwordRequirements).every(Boolean);
  const isFormValid = username && email && password && confirmPassword && displayName && 
                      isPasswordValid && password === confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    
    if (!isFormValid) {
      setFormError('Please fill in all fields and meet password requirements');
      return;
    }
    
    try {
      await register(username, email, password, displayName);
      navigate('/');
    } catch (err) {
      // Error is already set by the auth context, but we'll ensure it's displayed
      // The error from Cognito will be in the auth context error
    }
  };

  const clearError = () => {
    setFormError('');
  };

  const RequirementItem: React.FC<{ met: boolean; text: string }> = ({ met, text }) => (
    <div className="requirement-item">
      <span className={`requirement-check ${met ? 'met' : ''}`}>
        {met ? '✓' : '○'}
      </span>
      <span>{text}</span>
    </div>
  );

  return (
    <div className="register-container">
      <h2>Create an Account</h2>
      {(formError || error) && (
        <div className="error-alert">
          {formError || error}
        </div>
      )}
      <form onSubmit={handleSubmit}>
        
        <div className="form-group">
          <label htmlFor="username">Username</label>
          <input
            type="text"
            id="username"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              clearError();
            }}
            disabled={loading}
            required
          />
        </div>
        
        <div className="form-group">
          <label htmlFor="email">Email</label>
          <input
            type="email"
            id="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearError();
            }}
            disabled={loading}
            required
          />
        </div>
        
        <div className="form-group">
          <label htmlFor="displayName">Display Name</label>
          <input
            type="text"
            id="displayName"
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
              clearError();
            }}
            disabled={loading}
            required
          />
        </div>
        
        <div className="form-group">
          <label htmlFor="password">Password</label>
          <input
            type="password"
            id="password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              clearError();
            }}
            disabled={loading}
            required
          />
          <div className="password-requirements">
            <RequirementItem met={passwordRequirements.minLength} text="At least 8 characters" />
            <RequirementItem met={passwordRequirements.hasUppercase} text="One uppercase letter" />
            <RequirementItem met={passwordRequirements.hasLowercase} text="One lowercase letter" />
            <RequirementItem met={passwordRequirements.hasNumber} text="One number" />
            <RequirementItem met={passwordRequirements.hasSpecialChar} text="One special character" />
          </div>
        </div>
        
        <div className="form-group">
          <label htmlFor="confirmPassword">Confirm Password</label>
          <input
            type="password"
            id="confirmPassword"
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              clearError();
            }}
            disabled={loading}
            required
          />
        </div>
        
        <button type="submit" disabled={loading || !isFormValid}>
          {loading ? 'Creating Account...' : 'Register'}
        </button>
      </form>
      
      <p>
        Already have an account? <Link to="/login">Login</Link>
      </p>
    </div>
  );
};

export default Register;