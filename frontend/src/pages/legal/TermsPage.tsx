import { LegalPage } from './LegalPage';
import { LEGAL_ENTITY, termsSections, CASH_GRACE_HOURS, RIDER_COMMISSION_PCT } from '../../content/legal';

/**
 * The document every customer ticks, and every rider agrees to on application.
 *
 * It has to be honest about the two things that surprise people: the rider's commission
 * is theirs to pay and is separate from the fare, and an unpaid cash commission pauses
 * the account after the grace period. Both are stated in the same places a reader will
 * look for them (§5, §6 and §11) rather than buried in a definitions clause.
 */
export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of service"
      subtitle="The agreement"
      updated={LEGAL_ENTITY.lastUpdated}
      intro={`These terms govern every delivery booked through ${LEGAL_ENTITY.tradingName}, and every job a rider accepts. They are written to be read: short sections, plain sentences, no definitions clause hiding the awkward parts. The two things worth knowing before you start are that a rider pays us a ${RIDER_COMMISSION_PCT}% commission on the fare and that unpaid cash commission pauses an account after ${CASH_GRACE_HOURS} hours — §5, §6 and §11 explain both.`}
      sections={termsSections}
      other={{ label: 'Privacy & NDPR', to: '/privacy' }}
    />
  );
}
