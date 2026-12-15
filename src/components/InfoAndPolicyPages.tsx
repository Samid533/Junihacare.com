import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Truck,
} from 'lucide-react';
import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { apiClient, ApiError } from '../services/apiClient';
import { StaticPageKey } from '../types/store';
import { getActiveDeliveryZones } from '../utils/deliveryHelpers';
import { formatBdt } from '../utils/format';
import { pickLocalized } from '../utils/websiteHelpers';
import { SafeRichText } from './SafeRichText';

function InfoBreadcrumbs({ currentLabel }: { currentLabel: string }) {
  const { navigateToView, t } = useStore();
  return (
    <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-[var(--jc-paragraph)]">
      <button
        type="button"
        onClick={() => navigateToView('home')}
        className="font-medium text-[var(--jc-paragraph)] hover:text-[var(--jc-link-hover)] hover:underline"
      >
        {t.nav.home}
      </button>
      <ChevronRight className="h-3.5 w-3.5 text-[#B48A9E]" aria-hidden="true" />
      <span className="font-semibold text-[var(--jc-heading)]">{currentLabel}</span>
    </nav>
  );
}

function CustomCmsPageSection({
  pageKey,
  showHeading = true,
}: {
  pageKey: StaticPageKey;
  showHeading?: boolean;
}) {
  const { settings, locale, banglaEnabled } = useStore();
  const cms = settings.staticPages?.[pageKey];
  if (!cms) return null;

  const title = pickLocalized(cms.title, cms.titleBn, locale, banglaEnabled);
  const subtitle = pickLocalized(cms.subtitle, cms.subtitleBn, locale, banglaEnabled);
  const body = pickLocalized(cms.body, cms.bodyBn, locale, banglaEnabled).trim();

  if (!body) return null;

  return (
    <div className="mb-8 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-6">
      {showHeading && subtitle && (
        <p className="text-xs font-medium text-[var(--jc-accent)]">{subtitle}</p>
      )}
      {showHeading && title && (
        <h2 className="font-editorial mt-1 text-2xl font-semibold text-[var(--jc-heading)]">
          {title}
        </h2>
      )}
      <SafeRichText html={body} className={showHeading && (title || subtitle) ? 'mt-3' : ''} />
    </div>
  );
}

export function AboutUsPage() {
  const { settings, locale, banglaEnabled, navigateToView, openCatalogView } = useStore();
  const customAbout = settings.staticPages?.about;
  const aboutTitle =
    pickLocalized(customAbout?.title, customAbout?.titleBn, locale, banglaEnabled) ||
    `About ${settings.storeName}`;
  const aboutSubtitle =
    pickLocalized(customAbout?.subtitle, customAbout?.subtitleBn, locale, banglaEnabled) ||
    'Authentic Global Beauty, Trusted Every Day';
  const aboutBody = pickLocalized(customAbout?.body, customAbout?.bodyBn, locale, banglaEnabled).trim();

  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <InfoBreadcrumbs currentLabel={aboutTitle} />

      <div className="max-w-3xl">
        <p className="text-xs font-medium text-[var(--jc-accent)]">{aboutSubtitle}</p>
        <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
          {aboutTitle}
        </h1>
        {aboutBody ? (
          <SafeRichText html={aboutBody} className="mt-4 text-base" />
        ) : (
          <p className="mt-4 text-base leading-relaxed text-[var(--jc-paragraph)]">
            {`${settings.storeName} is a single-business cosmetics, skincare, and personal care house based in Dhaka, Bangladesh. We curate genuine Korean skincare, French pharmacy staples, and beloved global color cosmetics—never through open third-party marketplace sellers.`}
          </p>
        )}
      </div>

      <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
        <div className="rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-6">
          <ShieldCheck className="h-5 w-5 text-[var(--jc-accent)]" aria-hidden="true" />
          <h2 className="font-editorial mt-3 text-xl font-semibold text-[var(--jc-heading)]">
            Direct Single-Store Sourcing
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[var(--jc-paragraph)]">
            Every unit in our catalog is inspected, stored, and dispatched directly by our team.
            Manufacturer batch codes and seals remain untouched for your verification.
          </p>
        </div>

        <div className="rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-6">
          <CheckCircle2 className="h-5 w-5 text-[var(--jc-accent)]" aria-hidden="true" />
          <h2 className="font-editorial mt-3 text-xl font-semibold text-[var(--jc-heading)]">
            Climate-Controlled Studio
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[var(--jc-paragraph)]">
            Our Banani inventory room maintains cool, stable storage so sensitive actives,
            sunscreens, and lip formulations retain freshness through Dhaka’s warmer months.
          </p>
        </div>

        <div className="rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-6">
          <Truck className="h-5 w-5 text-[var(--jc-accent)]" aria-hidden="true" />
          <h2 className="font-editorial mt-3 text-xl font-semibold text-[var(--jc-heading)]">
            Thoughtful Nationwide Delivery
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-[var(--jc-paragraph)]">
            From 24-hour Dhaka dispatch to careful courier packaging across all 64 districts, every
            order includes live tracking and Cash on Delivery confidence.
          </p>
        </div>
      </div>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E9DCE2] bg-[var(--jc-secondary)]/50 p-6 sm:p-8">
        <div>
          <h2 className="font-editorial text-2xl font-semibold text-[var(--jc-heading)]">
            Ready to build your routine?
          </h2>
          <p className="mt-1 text-xs text-[var(--jc-paragraph)]">
            Explore our complete skincare and beauty catalog or contact our Banani concierge.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={openCatalogView}
            className="min-h-[44px] rounded-lg bg-[var(--jc-btn-bg)] px-5 text-xs font-semibold text-[var(--jc-btn-text)] hover:bg-[var(--jc-btn-hover)]"
          >
            Shop All Essentials
          </button>
          <button
            type="button"
            onClick={() => navigateToView('contact')}
            className="min-h-[44px] rounded-lg border border-[#E9A3BD] bg-[var(--jc-card-bg)] px-5 text-xs font-semibold text-[var(--jc-heading)] hover:border-[var(--jc-accent)]"
          >
            Contact Us
          </button>
        </div>
      </div>
    </section>
  );
}

export function ContactUsPage() {
  const { settings, locale, banglaEnabled, showToast } = useStore();
  const [fullName, setFullName] = useState('');
  const [phoneOrEmail, setPhoneOrEmail] = useState('');
  const [topic, setTopic] = useState<
    'Product Question' | 'Order Support' | 'Batch Verification' | 'Store Partnership' | 'General'
  >('Product Question');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const customContact = settings.staticPages?.contact;
  const contactTitle =
    pickLocalized(customContact?.title, customContact?.titleBn, locale, banglaEnabled) ||
    `Contact ${settings.storeName}`;
  const contactSubtitle =
    pickLocalized(customContact?.subtitle, customContact?.subtitleBn, locale, banglaEnabled) ||
    'Warm & Friendly Care';
  const contactBody = pickLocalized(
    customContact?.body,
    customContact?.bodyBn,
    locale,
    banglaEnabled
  ).trim();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      const res = await apiClient.submitContactInquiry({
        fullName,
        phoneOrEmail,
        topic,
        message,
      });
      setSubmittedRef(res.referenceId);
      setFullName('');
      setPhoneOrEmail('');
      setMessage('');
      showToast(`Inquiry ${res.referenceId} received by Juniha Care`, 'success');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Unable to send inquiry right now. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <InfoBreadcrumbs currentLabel={contactTitle} />

      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[var(--jc-accent)]">{contactSubtitle}</p>
        <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
          {contactTitle}
        </h1>
        {contactBody ? (
          <SafeRichText html={contactBody} className="mt-3" />
        ) : (
          <p className="mt-3 text-sm leading-relaxed text-[var(--jc-paragraph)]">
            Questions about shade matching, batch-code verification, or an active delivery? Reach our
            Dhaka team directly below.
          </p>
        )}
      </div>

      <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
            <div className="flex items-start gap-3">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[var(--jc-accent)]" />
              <div>
                <p className="text-xs font-semibold text-[#57243F]">Customer Care Hotline</p>
                <p className="mt-1 text-sm font-medium text-[#754C62] tabular-nums">
                  {settings.supportPhone}
                </p>
                <p className="mt-0.5 text-[11px] text-[#754C62]">Saturday – Thursday, 10 AM – 8 PM</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[var(--jc-accent)]" />
              <div>
                <p className="text-xs font-semibold text-[#57243F]">Support Email</p>
                <p className="mt-1 text-sm font-medium text-[#754C62]">{settings.supportEmail}</p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E9DCE2] bg-white p-5">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[var(--jc-accent)]" />
              <div>
                <p className="text-xs font-semibold text-[#57243F]">Banani Showroom &amp; Studio</p>
                <p className="mt-1 text-xs leading-relaxed text-[#754C62]">
                  {settings.showroomAddress}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E9DCE2] bg-white p-6 lg:col-span-7">
          {submittedRef ? (
            <div className="py-6 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-[var(--jc-accent)]" />
              <h2 className="font-editorial mt-3 text-2xl font-semibold text-[#57243F]">
                Thank You for Reaching Out
              </h2>
              <p className="mt-2 text-xs text-[#754C62]">
                Reference <strong className="font-mono text-[#57243F]">{submittedRef}</strong> has
                been logged. Our care specialist will respond within 1 business day.
              </p>
              <button
                type="button"
                onClick={() => setSubmittedRef(null)}
                className="mt-5 min-h-[42px] rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-5 text-xs font-semibold text-[#57243F] hover:border-[var(--jc-accent)]"
              >
                Send Another Message
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <h2 className="font-editorial text-2xl font-semibold text-[#57243F]">
                Send Us a Note
              </h2>

              {errorMsg && (
                <p role="alert" className="rounded-lg bg-[#F8DDE9] px-3 py-2 text-xs font-medium text-[#8C223D]">
                  {errorMsg}
                </p>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="contact-full-name" className="mb-1 block text-xs font-medium text-[#754C62]">Your Name *</label>
                  <input
                    id="contact-full-name"
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Tasnim Tabassum"
                    className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="contact-phone-email" className="mb-1 block text-xs font-medium text-[#754C62]">
                    Mobile or Email *
                  </label>
                  <input
                    id="contact-phone-email"
                    type="text"
                    required
                    minLength={5}
                    value={phoneOrEmail}
                    onChange={(e) => setPhoneOrEmail(e.target.value)}
                    placeholder="017XXXXXXXX or email"
                    className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="contact-topic" className="mb-1 block text-xs font-medium text-[#754C62]">Topic</label>
                <select
                  id="contact-topic"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value as typeof topic)}
                  className="min-h-[42px] w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] px-3 text-xs font-medium text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
                >
                  <option value="Product Question">Product &amp; Shade Question</option>
                  <option value="Order Support">Order &amp; Delivery Support</option>
                  <option value="Batch Verification">Batch Code Verification</option>
                  <option value="Store Partnership">Press / Brand Partnership</option>
                  <option value="General">General Inquiry</option>
                </select>
              </div>

              <div>
                <label htmlFor="contact-message" className="mb-1 block text-xs font-medium text-[#754C62]">Message *</label>
                <textarea
                  id="contact-message"
                  rows={4}
                  required
                  minLength={10}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Share your question or order ID..."
                  className="w-full rounded-lg border border-[#E9DCE2] bg-[#FFF9F5] p-3 text-xs text-[#57243F] focus:border-[var(--jc-accent)] focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="min-h-[44px] w-full rounded-lg bg-[var(--jc-accent)] px-6 text-xs font-semibold text-white hover:bg-[var(--jc-accent-hover)] disabled:opacity-60 sm:w-auto"
              >
                {submitting ? 'Sending...' : 'Submit Inquiry'}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

const FAQ_ITEMS = [
  {
    q: 'Are all products on Juniha Care 100% authentic?',
    a: 'Yes. Juniha Care operates strictly as a single-business store—never an open multi-vendor marketplace. All Korean, French, and US beauty essentials are sourced from authorized distributors with original packaging and manufacturer batch codes intact.',
  },
  {
    q: 'How fast is delivery in Dhaka and outside Dhaka?',
    a: 'Inside Dhaka Metro orders typically arrive within 24–48 hours. Nationwide deliveries across other districts arrive within 48–72 hours via trusted courier partners.',
  },
  {
    q: 'Can I pay via Cash on Delivery or bKash/Nagad?',
    a: 'Yes. Cash on Delivery is always available across Bangladesh. When enabled by our store owner, you can also complete payment via bKash, Nagad, or Card during checkout.',
  },
  {
    q: 'Do I need an account to place an order?',
    a: 'No—you can check out quickly as a guest with just your name, mobile number, and delivery address, or create a free customer profile to save addresses and review past orders.',
  },
  {
    q: 'Is Juniha Care skincare advice considered medical guidance?',
    a: 'No. Our skin type tags, concern collections, and Beauty Tips offer everyday cosmetic guidance only and are not medical advice or dermatological diagnosis. We recommend patch-testing new active formulas.',
  },
];

export function FaqPage() {
  const [openIdx, setOpenIdx] = useState<number | null>(0);
  const { settings, locale, banglaEnabled, navigateToView } = useStore();
  const customFaq = settings.staticPages?.faq;
  const faqTitle =
    pickLocalized(customFaq?.title, customFaq?.titleBn, locale, banglaEnabled) ||
    'Frequently Asked Questions';
  const faqSubtitle =
    pickLocalized(customFaq?.subtitle, customFaq?.subtitleBn, locale, banglaEnabled) ||
    'Helpful Answers';

  return (
    <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <InfoBreadcrumbs currentLabel={faqTitle} />

      <div className="max-w-2xl">
        <p className="text-xs font-medium text-[var(--jc-accent)]">{faqSubtitle}</p>
        <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
          {faqTitle}
        </h1>
      </div>

      <div className="mt-8">
        <CustomCmsPageSection pageKey="faq" showHeading={false} />
      </div>

      <div className="mt-6 space-y-3">
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div
              key={item.q}
              className="overflow-hidden rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)]"
            >
              <button
                type="button"
                onClick={() => setOpenIdx(isOpen ? null : idx)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-semibold text-[var(--jc-heading)] hover:bg-[var(--jc-bg)]"
              >
                <span>{item.q}</span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[var(--jc-accent)] transition-transform ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="border-t border-[#F2F0F1] px-5 py-4 text-xs leading-relaxed text-[var(--jc-paragraph)]">
                  {item.a}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-8 flex items-center justify-between rounded-2xl border border-[#E9DCE2] bg-[#F8DDE9]/45 p-5 text-xs text-[var(--jc-heading)]">
        <span>Still have a question about a product or order?</span>
        <button
          type="button"
          onClick={() => navigateToView('contact')}
          className="font-semibold text-[var(--jc-link)] hover:text-[var(--jc-link-hover)] hover:underline"
        >
          Contact Care Team
        </button>
      </div>
    </section>
  );
}

export function PolicyPage({
  type,
}: {
  type: 'privacy' | 'terms' | 'shipping' | 'returns';
}) {
  const { settings, locale, banglaEnabled } = useStore();
  const customPage = settings.staticPages?.[type];

  const activeZones = getActiveDeliveryZones(settings);
  const zoneSummaryList = activeZones
    .map(
      (z) =>
        `${z.name} (${formatBdt(z.feeBdt)}${z.estimatedDelivery ? ` · ${z.estimatedDelivery}` : ''})`
    )
    .join('; ');

  const content = {
    shipping: {
      title: 'Shipping Policy',
      kicker: 'Bangladesh Delivery Standards',
      sections: [
        {
          heading: 'Delivery Zones & Charges',
          body: `${zoneSummaryList || `Inside Dhaka (${formatBdt(settings.insideDhakaFeeBdt)}), Outside Dhaka (${formatBdt(settings.outsideDhakaFeeBdt)})`}. Orders totaling ${formatBdt(
            settings.freeDeliveryThresholdBdt
          )} or more qualify automatically for complimentary delivery across Bangladesh (unless a zone specifies a custom free-shipping threshold).`,
        },
        {
          heading: 'Dispatch & Transit Times',
          body: 'Orders confirmed before 2:00 PM BST are packed the same day in cushioned blush-wrap protection. Exact estimated delivery windows for each active delivery zone are displayed at checkout.',
        },
        {
          heading: 'Live Tracking',
          body: 'Use your Order ID (e.g., JC-1042) or checkout phone number anytime on our Track Order page to see real-time packing and courier milestones.',
        },
      ],
    },
    returns: {
      title: 'Return & Refund Policy',
      kicker: 'Customer Protection',
      sections: [
        {
          heading: '7-Day Sealed Return Window',
          body: 'Due to hygiene standards for skincare and cosmetics, unopened items in original manufacturer-sealed packaging may be returned or exchanged within 7 days of delivery.',
        },
        {
          heading: 'Damaged or Incorrect Parcels',
          body: `If an item arrives damaged in transit or differs from your order confirmation, please contact ${settings.supportPhone} or ${settings.supportEmail} within 48 hours with clear parcel photos for an immediate replacement or full refund.`,
        },
        {
          heading: 'Refund Method & Timing',
          body: 'Approved refunds for prepaid bKash, Nagad, or Card orders are processed back to your payment account within 3–5 business days.',
        },
      ],
    },
    privacy: {
      title: 'Privacy Policy',
      kicker: 'Data Protection & Security',
      sections: [
        {
          heading: 'Information We Collect',
          body: `${settings.storeName} collects only the details needed to fulfill your order and provide customer support—your name, mobile number, optional email, delivery address, and order history.`,
        },
        {
          heading: 'How Your Information Is Used',
          body: 'Contact and address information is used solely for parcel dispatch, courier coordination, order status updates, and requested support inquiries. We never sell customer lists to third parties.',
        },
        {
          heading: 'Cart & Account Preferences',
          body: 'Your shopping bag, language preference, and optional wishlist are stored locally in your browser for convenience alongside secure server-side order records.',
        },
      ],
    },
    terms: {
      title: 'Terms & Conditions',
      kicker: 'Storefront Guidelines',
      sections: [
        {
          heading: 'Single-Store Retail Guarantee',
          body: `All purchases made on this site are fulfilled directly by ${settings.storeName} Bangladesh. Product availability and stock counts update live as orders are placed.`,
        },
        {
          heading: 'Pricing & Promotions',
          body: 'All prices are listed in Bangladeshi Taka (BDT ৳). Promotional coupon codes and combo offer savings apply only to eligible active items prior to order confirmation.',
        },
        {
          heading: 'Cosmetic Product Use',
          body: 'Descriptions and routine guides are cosmetic product information only and are not medical advice. Always inspect ingredient lists and patch-test sensitive formulas.',
        },
      ],
    },
  }[type];

  const resolvedTitle =
    pickLocalized(customPage?.title, customPage?.titleBn, locale, banglaEnabled) || content.title;
  const resolvedSubtitle =
    pickLocalized(customPage?.subtitle, customPage?.subtitleBn, locale, banglaEnabled) ||
    content.kicker;

  return (
    <section className="mx-auto max-w-4xl px-4 py-10 sm:px-6 sm:py-14">
      <InfoBreadcrumbs currentLabel={resolvedTitle} />

      <div className="border-b border-[#E9DCE2] pb-6">
        <p className="text-xs font-medium text-[var(--jc-accent)]">{resolvedSubtitle}</p>
        <h1 className="font-editorial mt-1 text-4xl font-semibold text-[var(--jc-heading)] sm:text-5xl">
          {resolvedTitle}
        </h1>
      </div>

      <div className="mt-8 space-y-6">
        <CustomCmsPageSection pageKey={type} showHeading={false} />
        {content.sections.map((sec) => (
          <div
            key={sec.heading}
            className="rounded-2xl border border-[#E9DCE2] bg-[var(--jc-card-bg)] p-6"
          >
            <h2 className="font-editorial text-xl font-semibold text-[var(--jc-heading)]">
              {sec.heading}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-[var(--jc-paragraph)]">{sec.body}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
