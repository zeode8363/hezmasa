import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let friendly = 'حدث خطأ غير متوقع في عرض البيانات.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) {
        friendly = parsed.error.includes('Missing or insufficient permissions')
          ? 'تعذر تنفيذ العملية بسبب قيود الصلاحيات.'
          : parsed.error;
      }
    } catch {
      if (error.message) friendly = error.message;
    }
    return { hasError: true, message: friendly };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught application error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="min-h-screen flex items-center justify-center bg-white dark:bg-[#0E0A0B] text-[#1A1416] dark:text-[#F5F1ED] p-6"
        >
          <div className="max-w-md w-full rounded-2xl border border-[#EAE4E0] dark:border-[#2D2125] bg-[#FAF9F6] dark:bg-[#181214] p-7 text-center space-y-4">
            <h1 className="text-xl font-bold text-[#791C2E] dark:text-[#E37589]">
              حدث عارض مؤقت
            </h1>
            <p className="text-sm text-[#6B5E62] dark:text-[#A9989E]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-6 rounded-xl bg-[#791C2E] dark:bg-[#B5334C] text-white text-sm font-semibold cursor-pointer"
            >
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
