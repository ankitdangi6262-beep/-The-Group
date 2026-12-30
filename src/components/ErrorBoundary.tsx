import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught error:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="nior-bg flex min-h-screen items-center justify-center p-6 text-[#eef0ff]">
          <div className="w-full max-w-md rounded-3xl bg-[#12142e]/95 p-8 text-center ring-1 ring-[#2a2e55]">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#fb7185]/15 ring-1 ring-[#fb7185]/50">
              <ShieldAlert className="h-7 w-7 text-[#fb8fa5]" aria-hidden="true" />
            </div>
            <h1 className="font-display text-lg font-bold tracking-wider text-white">
              Something went wrong
            </h1>
            <p className="mt-2 break-words text-sm text-[#9aa3c7]">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="font-display mt-6 min-h-11 rounded-full bg-gradient-to-r from-[#ffd94d] to-[#2ee6c8] px-6 text-sm font-black tracking-widest text-[#10131f]"
            >
              RELOAD
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
