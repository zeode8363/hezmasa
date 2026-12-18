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
    let friendly = 'صار خلل بسيط بعرض الصفحة، جرّب تحدّثها وبتضبط إن شاء الله.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error) {
        friendly = parsed.error.includes('Missing or insufficient permissions')
          ? 'ما قدرنا نكمل العملية بسبب الصلاحيات.'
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
          className="min-h-screen flex items-center justify-center bg-[#F8F6EF] dark:bg-[#181213] text-[#36171D] dark:text-[#F8F6EF] p-6"
        >
          <div className="max-w-md w-full rounded-2xl border border-[#E4DBC3] dark:border-[#3A262B] bg-white dark:bg-[#22191B] p-7 text-center space-y-4">
            <h1 className="text-xl font-bold text-[#791C2E] dark:text-[#F4B8C4]">
              تعطّل شي بسيط.. لا تشيل هم
            </h1>
            <p className="text-sm text-[#6E4F55] dark:text-[#D6C9C4]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-6 rounded-xl bg-[#C42348] hover:bg-[#791C2E] text-white text-sm font-semibold cursor-pointer transition-colors"
            >
              حدّث الصفحة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
