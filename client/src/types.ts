export interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export interface SetupFormData {
  jobTitle: string;
  cv: string;
  jobDescription: string;
  coverLetter: string;
  additionalInfo: string;
}

export interface SessionInfo {
  id: string;
  status: 'active' | 'completed';
  questionCount: number;
  jobTitle: string;
  hasReport: boolean;
}
