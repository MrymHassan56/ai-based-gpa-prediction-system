export type UserRole = 'Student' | 'Advisor' | 'Admin';

export type AccountStatus =
  | 'OTP_PENDING'
  | 'PENDING_ADMIN_VERIFICATION'
  | 'ACTIVE'
  | 'REJECTED'
  | 'SUSPENDED'
  | 'BANNED'
  | 'DELETED';

export type RiskLevel = 'Low' | 'Medium' | 'High';

export interface UserProfile {
  user_id: number;
  student_code?: string | null;
  full_name: string;
  username?: string | null;
  email: string;
  phone?: string | null;
  address?: string | null;
  department: string;
  semester: string;
  role: UserRole;
  account_status: AccountStatus;
  assigned_advisor_id?: number | null;
  created_at?: string;
}

export interface ModelMetric {
  id: string;
  name: string;
  mae: number;
  rmse: number;
  r2: number;
  accuracy_pct: number;
  within_025_pct: number;
}

export interface FeatureImportance {
  feature: string;
  importance: number;
  standardized_weight: number;
}

export interface ModelSummary {
  version: string;
  trained_at: string;
  total_records: number;
  train_records: number;
  test_records: number;
  best_model_id: string;
  best_model_name: string;
  best_metrics: ModelMetric;
  meets_accuracy_target: boolean;
  models_comparison: ModelMetric[];
  feature_importance: FeatureImportance[];
}

export interface FactorImpact {
  factor: string;
  value?: number;
  impact: number;
}

export interface PredictionResult {
  prediction_id?: number;
  record_id?: number;
  predicted_gpa: number;
  risk_level: RiskLevel;
  flagged_for_review: boolean | number;
  model_version: string;
  algorithm_used: string;
  accuracy_score: number;
  r2_score?: number;
  mae?: number;
  rmse?: number;
  factor_breakdown: FactorImpact[];
  recommendations: string[];
  prediction_date?: string;
  created_at?: string;
}

export interface AcademicRecord {
  record_id: number;
  student_id: number;
  semester: string;
  previous_gpa: number;
  attendance: number;
  study_hours_week: number;
  quiz_scores: number;
  assignment_scores: number;
  midterm_marks: number;
  tutoring: number;
  extracurricular: number;
  source: string;
  created_at: string;
}

export interface CohortStudent {
  user_id?: number;
  student_code: string;
  full_name?: string;
  email?: string;
  department: string;
  semester: string;
  previous_gpa: number;
  attendance: number;
  study_hours_week: number;
  quiz_scores: number;
  assignment_scores: number;
  midterm_marks?: number;
  predicted_gpa: number;
  accuracy_score?: number;
  risk_level: RiskLevel;
  flagged_for_review?: number;
  algorithm_used?: string;
  factor_breakdown?: FactorImpact[];
  recommendations?: string[];
  prediction_date?: string;
}

export interface DirectMessage {
  message_id: number;
  sender_id: number;
  receiver_id: number;
  sender_name?: string;
  sender_role?: string;
  receiver_name?: string;
  subject: string;
  body: string;
  is_read: number;
  created_at: string;
}

export interface AppNotification {
  notification_id: number;
  user_id: number;
  channel: string;
  category: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

export interface CounsellingSession {
  session_id: number;
  advisor_id: number;
  student_id: number;
  advisor_name?: string;
  student_name?: string;
  student_code?: string;
  scheduled_at: string;
  topic: string;
  notes?: string | null;
  status: string;
}

export interface SystemLogItem {
  log_id: number;
  admin_id?: number | null;
  actor_role: string;
  actor_name?: string | null;
  action_performed: string;
  details?: string | null;
  created_at: string;
}
