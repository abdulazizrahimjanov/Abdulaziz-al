import React from 'react';
import type { AIProviderId } from '../types/domain';

export const ProviderLogo: React.FC<{ provider: AIProviderId; className?: string }> = ({
  provider,
  className = 'w-6 h-6',
}) => {
  switch (provider) {
    case 'openai':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="M12 6.5v11M6.5 12h11M8.2 8.2l7.6 7.6M15.8 8.2l-7.6 7.6"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'gemini':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 2.5C12.8 8.1 15.9 11.2 21.5 12C15.9 12.8 12.8 15.9 12 21.5C11.2 15.9 8.1 12.8 2.5 12C8.1 11.2 11.2 8.1 12 2.5Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
        </svg>
      );
    case 'anthropic':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M14.8 5h-2.5L6.5 19h2.6l1.2-3.1h5.4l1.2 3.1h2.6L14.8 5Zm-3.6 8.5L13 8.6l1.8 4.9h-3.6Z"
            fill="currentColor"
          />
        </svg>
      );
    case 'deepseek':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4 13c3-5.5 7.5-7 11-5 2.5 1.4 3.5 4.2 5 4.5-1.5 2.2-3 4.8-6.5 5.8-4 1.1-7.8-.8-9.5-5.3Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />
          <circle cx="14.5" cy="11.5" r="1.25" fill="currentColor" />
        </svg>
      );
    case 'mistral':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M4 6h4v4H4V6Zm6 4h4v4h-4v-4Zm6-4h4v4h-4V6ZM4 14h4v4H4v-4Zm12 0h4v4h-4v-4Z"
            fill="currentColor"
          />
        </svg>
      );
    case 'openrouter':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="6" cy="12" r="2.5" stroke="currentColor" strokeWidth="1.75" />
          <circle cx="18" cy="7" r="2.5" stroke="currentColor" strokeWidth="1.75" />
          <circle cx="18" cy="17" r="2.5" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="M8.5 11.2 15.5 7.8M8.5 12.8l7 3.4"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      );
  }
};
