-- ============================================================================
-- Phase 2: MySQL 8.x Normalized Relational Schema (3NF)
-- AI Based GPA Prediction System (SDD Section 4.7 - 4.9, Tables 4.1 - 4.8)
-- Compatible with MySQL 8.x for VS Code / Production deployment
-- ============================================================================

CREATE DATABASE IF NOT EXISTS gpa_prediction_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE gpa_prediction_db;

-- Table 4.1 & 4.5: Users (Students, Academic Advisors, Administrators)
CREATE TABLE IF NOT EXISTS users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  student_code VARCHAR(32) NULL UNIQUE,
  full_name VARCHAR(100) NOT NULL,
  username VARCHAR(60) NULL UNIQUE,
  email VARCHAR(150) NOT NULL UNIQUE,
  phone VARCHAR(30) NULL,
  address VARCHAR(255) NULL,
  department VARCHAR(100) NOT NULL DEFAULT 'Computer Science',
  semester VARCHAR(40) NOT NULL DEFAULT 'Fall 2026',
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('Student', 'Advisor', 'Admin') NOT NULL DEFAULT 'Student',
  account_status ENUM('OTP_PENDING', 'PENDING_ADMIN_VERIFICATION', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'BANNED', 'DELETED') NOT NULL DEFAULT 'OTP_PENDING',
  assigned_advisor_id INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_email (email),
  INDEX idx_users_role_status (role, account_status),
  CONSTRAINT fk_users_advisor FOREIGN KEY (assigned_advisor_id) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- OTP Verification Table (SDD Table 3.3, FR-1.2: 5-minute expiry, max 5 attempts, max 3 resends/hour)
CREATE TABLE IF NOT EXISTS otp_verifications (
  otp_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  email VARCHAR(150) NOT NULL,
  otp_code_hash VARCHAR(255) NOT NULL,
  purpose ENUM('REGISTRATION', 'PASSWORD_RESET', 'CONTACT_CHANGE') NOT NULL DEFAULT 'REGISTRATION',
  attempts INT NOT NULL DEFAULT 0,
  resend_count INT NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  consumed TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_otp_email (email, created_at),
  CONSTRAINT fk_otp_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Table 4.2 & 4.6: Academic Records
CREATE TABLE IF NOT EXISTS academic_records (
  record_id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  semester VARCHAR(40) NOT NULL DEFAULT 'Fall 2026',
  previous_gpa DECIMAL(3,2) NOT NULL,
  attendance DECIMAL(5,2) NOT NULL,
  study_hours_week DECIMAL(4,1) NOT NULL DEFAULT 15.0,
  quiz_scores DECIMAL(5,2) NOT NULL DEFAULT 75.00,
  assignment_scores DECIMAL(5,2) NOT NULL,
  midterm_marks DECIMAL(5,2) NOT NULL DEFAULT 75.00,
  tutoring TINYINT(1) NOT NULL DEFAULT 0,
  extracurricular TINYINT(1) NOT NULL DEFAULT 0,
  source ENUM('STUDENT_INPUT', 'CSV_UPLOAD', 'SIS_SYNC') NOT NULL DEFAULT 'STUDENT_INPUT',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_acad_student_sem (student_id, semester),
  CONSTRAINT chk_acad_gpa CHECK (previous_gpa >= 0.00 AND previous_gpa <= 4.00),
  CONSTRAINT chk_acad_att CHECK (attendance >= 0.00 AND attendance <= 100.00),
  CONSTRAINT fk_acad_student FOREIGN KEY (student_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Table 4.3 & 4.7: Prediction Logs
CREATE TABLE IF NOT EXISTS prediction_logs (
  prediction_id INT AUTO_INCREMENT PRIMARY KEY,
  student_id INT NOT NULL,
  record_id INT NULL,
  model_version VARCHAR(40) NOT NULL,
  algorithm_used VARCHAR(80) NOT NULL,
  predicted_gpa DECIMAL(3,2) NOT NULL,
  accuracy_score DECIMAL(5,2) NOT NULL,
  risk_level ENUM('Low', 'Medium', 'High') NOT NULL,
  flagged_for_review TINYINT(1) NOT NULL DEFAULT 0,
  factor_breakdown_json JSON NULL,
  recommendations_json JSON NULL,
  prediction_date DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_pred_student_date (student_id, prediction_date),
  INDEX idx_pred_risk (risk_level, flagged_for_review),
  CONSTRAINT chk_pred_gpa CHECK (predicted_gpa >= 0.00 AND predicted_gpa <= 4.00),
  CONSTRAINT chk_pred_acc CHECK (accuracy_score >= 0.00 AND accuracy_score <= 100.00),
  CONSTRAINT fk_pred_student FOREIGN KEY (student_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_pred_record FOREIGN KEY (record_id) REFERENCES academic_records(record_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Table 4.4 & 4.8: System Audit Logs
CREATE TABLE IF NOT EXISTS system_logs (
  log_id INT AUTO_INCREMENT PRIMARY KEY,
  admin_id INT NULL,
  actor_role VARCHAR(30) NOT NULL DEFAULT 'System',
  action_performed VARCHAR(255) NOT NULL,
  details TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_syslog_time (created_at),
  CONSTRAINT fk_syslog_admin FOREIGN KEY (admin_id) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Model Metadata Collection (SDD Section 4.9.2 & FR-2.3 / FR-3.1)
CREATE TABLE IF NOT EXISTS model_metadata (
  model_id INT AUTO_INCREMENT PRIMARY KEY,
  version VARCHAR(40) NOT NULL UNIQUE,
  algorithm_name VARCHAR(80) NOT NULL,
  mae DECIMAL(6,4) NOT NULL,
  rmse DECIMAL(6,4) NOT NULL,
  r2_score DECIMAL(6,4) NOT NULL,
  accuracy_pct DECIMAL(5,2) NOT NULL,
  train_records INT NOT NULL,
  test_records INT NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  metrics_json JSON NOT NULL,
  trained_by INT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_model_admin FOREIGN KEY (trained_by) REFERENCES users(user_id) ON DELETE SET NULL
) ENGINE=InnoDB;

-- Module 2 / Module 5: Advisor-to-Student Messages (FR-5.2)
CREATE TABLE IF NOT EXISTS messages (
  message_id INT AUTO_INCREMENT PRIMARY KEY,
  sender_id INT NOT NULL,
  receiver_id INT NOT NULL,
  subject VARCHAR(160) NOT NULL,
  body TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_msg_receiver (receiver_id, is_read),
  CONSTRAINT fk_msg_sender FOREIGN KEY (sender_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_msg_receiver FOREIGN KEY (receiver_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Module 5: Notifications (FR-5.1)
CREATE TABLE IF NOT EXISTS notifications (
  notification_id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  channel ENUM('in-app', 'email', 'sms') NOT NULL DEFAULT 'in-app',
  category ENUM('PREDICTION', 'RISK_ALERT', 'MESSAGE', 'ACCOUNT', 'COUNSELLING') NOT NULL,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  is_read TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_user (user_id, is_read),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Counselling Sessions (SDD Section 2.5.2 & Figure 3.4)
CREATE TABLE IF NOT EXISTS counselling_sessions (
  session_id INT AUTO_INCREMENT PRIMARY KEY,
  advisor_id INT NOT NULL,
  student_id INT NOT NULL,
  scheduled_at DATETIME NOT NULL,
  topic VARCHAR(200) NOT NULL,
  notes TEXT NULL,
  status ENUM('SCHEDULED', 'COMPLETED', 'CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sess_advisor FOREIGN KEY (advisor_id) REFERENCES users(user_id) ON DELETE CASCADE,
  CONSTRAINT fk_sess_student FOREIGN KEY (student_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- System Configuration (Externalized thresholds per NFR Maintainability 3.7.6)
CREATE TABLE IF NOT EXISTS system_config (
  config_key VARCHAR(80) PRIMARY KEY,
  config_value VARCHAR(255) NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

INSERT IGNORE INTO system_config (config_key, config_value) VALUES
  ('risk_low_min_gpa', '3.00'),
  ('risk_medium_min_gpa', '2.30'),
  ('otp_expiry_minutes', '5'),
  ('otp_max_attempts', '5'),
  ('accuracy_target_pct', '85.0');
