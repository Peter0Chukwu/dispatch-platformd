import { LegalPage } from './LegalPage';
import { LEGAL_ENTITY, privacySections } from '../../content/legal';

/**
 * Privacy policy written against what the platform actually does: NIN and licence
 * documents for riders, parcel and proof-of-delivery photographs, delivery chats,
 * masked calls, a Supabase database in London, Paystack for money, Termii for SMS.
 *
 * The section that matters most legally is §7 — we transfer personal data out of
 * Nigeria, and saying so plainly is better than a sentence nobody reads.
 */
export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy & NDPR policy"
      subtitle="Your data"
      updated={LEGAL_ENTITY.lastUpdated}
      intro={`Traders Welfare Logistics carries parcels, and carrying a parcel means knowing an address, a phone number and a name. This policy says exactly what we collect, why, who else sees it, where it is stored, how long we keep it, and how to make us delete it. It is written for the Nigeria Data Protection Act 2023, and it describes the platform as it actually works rather than as a template imagines it might.`}
      sections={privacySections}
      other={{ label: 'Terms of service', to: '/terms' }}
    />
  );
}
