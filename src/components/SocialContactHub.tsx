import React from 'react';
import { ExternalLink, Mail, MessageCircle, Send } from 'lucide-react';
import {
  normalizeSafeEmail,
  normalizeSocialLink,
  normalizeSupportAccountHref,
  type NormalizedSocialLink,
} from '../shared/social.ts';
import type { SitePublicConfig, SupportAccountItem } from '../types.ts';

interface SocialContactHubProps {
  config: Partial<SitePublicConfig>;
  variant?: 'footer' | 'card';
  className?: string;
}

const PlatformGlyph: React.FC<{ platform: NormalizedSocialLink['platform'] }> = ({ platform }) => {
  switch (platform) {
    case 'x':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
          <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
          <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5.8 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1.84-.1z" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
          <path d="M23.5 6.19a3.02 3.02 0 0 0-2.12-2.14C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.5A3.02 3.02 0 0 0 .5 6.19C0 8.07 0 12 0 12s0 3.93.5 5.81a3.02 3.02 0 0 0 2.12 2.14c1.88.5 9.38.5 9.38.5s7.5 0 9.38-.5a3.02 3.02 0 0 0 2.12-2.14C24 15.93 24 12 24 12s0-3.93-.5-5.81zM9.75 15.57V8.43L15.82 12l-6.07 3.57z" />
        </svg>
      );
    case 'snapchat':
      return (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 2.5c2.9 0 5.1 2.2 5.1 5.2 0 .9-.1 1.9-.2 2.6.5.2 1 .2 1.3.1.4-.1.9.1 1 .5.1.5-.3.9-.8 1.1-.4.2-.8.3-.9.5-.1.3.4 1.2 1.2 2 .8.8 1.7 1.3 2.3 1.5.4.1.5.6.3 1-.3.5-1 .8-1.9.9-.2 0-.3.2-.4.5-.1.4-.4.7-.9.6-.5-.1-1.2-.2-1.9-.1-1 .1-1.8 1.2-2.9 1.7-.4.2-.9.3-1.3.3s-.9-.1-1.3-.3c-1.1-.5-1.9-1.6-2.9-1.7-.7-.1-1.4 0-1.9.1-.5.1-.8-.2-.9-.6-.1-.3-.2-.5-.4-.5-.9-.1-1.6-.4-1.9-.9-.2-.4-.1-.9.3-1 .6-.2 1.5-.7 2.3-1.5.8-.8 1.3-1.7 1.2-2-.1-.2-.5-.3-.9-.5-.5-.2-.9-.6-.8-1.1.1-.4.6-.6 1-.5.3.1.8.1 1.3-.1-.1-.7-.2-1.7-.2-2.6 0-3 2.2-5.2 5.1-5.2z" />
        </svg>
      );
  }
};

function renderSupportIcon(type: SupportAccountItem['type']) {
  if (type === 'email') return <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  if (type === 'whatsapp') return <MessageCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  if (type === 'telegram') return <Send className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  return <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
}

export const SocialContactHub: React.FC<SocialContactHubProps> = ({
  config,
  variant = 'footer',
  className = '',
}) => {
  const socials = [
    normalizeSocialLink('x', config.socialX),
    normalizeSocialLink('instagram', config.socialInstagram),
    normalizeSocialLink('tiktok', config.socialTiktok),
    normalizeSocialLink('youtube', config.socialYoutube),
    normalizeSocialLink('snapchat', config.socialSnapchat),
  ].filter((x): x is NormalizedSocialLink => x !== null);

  const contactEmail = normalizeSafeEmail(config.contactEmail);
  const supportEmail = normalizeSafeEmail(config.supportEmail);

  const supportAccounts = (config.supportAccounts ?? [])
    .map((item) => ({ item, href: normalizeSupportAccountHref(item) }))
    .filter((entry): entry is { item: SupportAccountItem; href: string } => entry.href !== null);

  // STRICT AUTO-HIDE: render literally nothing if no valid links/emails/accounts exist
  if (socials.length === 0 && !contactEmail && !supportEmail && supportAccounts.length === 0) {
    return null;
  }

  const wrapperCls =
    variant === 'card'
      ? 'rounded-2xl bg-[#FFFFFF] dark:bg-[#22191B] border border-[#E6DFC5] dark:border-[#3A262B] p-5 space-y-4'
      : 'space-y-3 pt-4 border-t border-[#E6DFC5]/80 dark:border-[#3A262B]/80';

  return (
    <div className={`${wrapperCls} ${className}`}>
      {variant === 'card' && (
        <h3 className="text-[15px] font-bold text-[#36171D] dark:text-[#F8F6EF]">
          تبي تتواصل معنا أو عندك مشكلة؟
        </h3>
      )}

      {socials.length > 0 && (
        <div className="space-y-1.5">
          {variant === 'footer' && (
            <p className="text-[11.5px] font-medium text-[#6E4F55] dark:text-[#D6C9C4] text-center sm:text-start">
              تابعنا هنا
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            {socials.map((s) => (
              <a
                key={s.platform}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${s.label} (${s.handle})`}
                title={s.label}
                className="inline-flex items-center gap-2 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#EDE8D0]/65 dark:bg-[#2A1F22] border border-[#DFD8BE] dark:border-[#3A262B] text-[#36171D] dark:text-[#F8F6EF] hover:border-[#791C2E] hover:text-[#791C2E] dark:hover:border-[#C42348] dark:hover:text-[#F4B8C4] transition-colors text-[12.5px] font-medium"
              >
                <PlatformGlyph platform={s.platform} />
                <span className="hidden sm:inline">{s.label}</span>
                <span className="ltr-isolate text-[11.5px] text-[#6E4F55] dark:text-[#D6C9C4]">{s.handle}</span>
              </a>
            ))}
          </div>
        </div>
      )}

      {(contactEmail || supportEmail) && (
        <div className="space-y-1.5">
          {variant === 'footer' && (
            <p className="text-[11.5px] font-medium text-[#6E4F55] dark:text-[#D6C9C4] text-center sm:text-start">
              تبي تتواصل معنا أو عندك مشكلة؟
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-5 gap-y-2 text-[12.5px]">
            {contactEmail && (
              <a
                href={`mailto:${contactEmail}`}
                className="inline-flex items-center gap-1.5 text-[#5F4349] dark:text-[#D6C9C4] hover:text-[#791C2E] dark:hover:text-[#F4B8C4] transition-colors"
              >
                <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>إيميل التواصل:</span>
                <span className="ltr-isolate font-medium text-[#36171D] dark:text-[#F8F6EF]">
                  {contactEmail}
                </span>
              </a>
            )}
            {supportEmail && (
              <a
                href={`mailto:${supportEmail}`}
                className="inline-flex items-center gap-1.5 text-[#5F4349] dark:text-[#D6C9C4] hover:text-[#791C2E] dark:hover:text-[#F4B8C4] transition-colors"
              >
                <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>الدعم الفني:</span>
                <span className="ltr-isolate font-medium text-[#36171D] dark:text-[#F8F6EF]">
                  {supportEmail}
                </span>
              </a>
            )}
          </div>
        </div>
      )}

      {supportAccounts.length > 0 && (
        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
          {supportAccounts.map(({ item, href }) => (
            <a
              key={item.id}
              href={href}
              target={item.type === 'email' ? undefined : '_blank'}
              rel={item.type === 'email' ? undefined : 'noopener noreferrer'}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-xl border border-[#DFD8BE] dark:border-[#3A262B] bg-[#FFFFFF] dark:bg-[#1E1618] text-[12px] font-medium text-[#36171D] dark:text-[#F8F6EF] hover:border-[#791C2E] dark:hover:border-[#C42348] transition-colors"
            >
              {renderSupportIcon(item.type)}
              <span>{item.label}</span>
              <span className="ltr-isolate text-[#6E4F55] dark:text-[#D6C9C4] max-w-[150px] truncate">
                {item.value}
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
};
