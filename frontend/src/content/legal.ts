/**
 * LEGAL COPY — TERMS OF SERVICE AND PRIVACY / NDPR POLICY
 *
 * One place to edit. The company details below appear on both documents and in the
 * footer of every page; changing them here changes them everywhere. Nothing in this
 * file is generated at runtime and nothing is fetched from the server — a customer
 * must be able to read the terms of the contract they are being asked to accept.
 *
 * REVIEW NOTE (delete before publishing if you prefer):
 * This is written against how the platform actually behaves — the 5% rider commission,
 * the seven-day cash settlement window and the automatic pause, the documents riders
 * upload, the processors that receive data, the region the database lives in. It is a
 * serious draft, not a substitute for a Nigerian lawyer reading it once. Two things in
 * particular are worth five minutes of professional attention: the liability cap in
 * §9 of the terms, and the cross-border transfer wording in §7 of the privacy policy.
 */

export const LEGAL_ENTITY = {
  /** TODO: the exact name on your CAC certificate, including the suffix. */
  registeredName: 'Traders Welfare Logistics Limited',
  tradingName: 'Traders Welfare Logistics',
  /**
   * OPTIONAL — leave an empty string until you have it. Most documents print the RC
   * number beside the company name; a fake one is worse than none, because it is a
   * statement of fact about a registered company that anyone can check at the CAC.
   * Empty means the pages simply omit it (see `registrationLabel`).
   */
  rcNumber: '' as string,
  /** TODO: the registered office address on your CAC filing. */
  registeredOffice: 'Benin City, Edo State, Nigeria',
  siteUrl: 'https://traderswelfarelogistics.online',
  /**
   * These two addresses are published on a public page, and NDPR requires that a data
   * subject can actually reach the controller — so they must be addresses that receive
   * mail today, not ones that will exist later.
   *
   * They are set to Gmail "+tag" aliases, which deliver into one inbox while keeping
   * support mail and privacy requests apart, and they work immediately. When you have a
   * mailbox on your own domain, change these two lines and nothing else:
   *
   *   supportEmail: 'support@traderswelfarelogistics.online',
   *   privacyEmail: 'privacy@traderswelfarelogistics.online',
   */
  supportEmail: 'peterexchukwu+support@gmail.com',
  privacyEmail: 'peterexchukwu+privacy@gmail.com',
  /**
   * OPTIONAL — an empty string omits the phone number from the documents rather than
   * printing one that rings nowhere. Set it in +234 form when you have a line you answer.
   */
  supportPhone: '' as string,
  jurisdiction: 'Edo State, Nigeria',
  /** TODO: the day you publish these pages. */
  lastUpdated: '2 December 2026',
  /** The supervisory authority for data protection in Nigeria. */
  regulator: 'Nigeria Data Protection Commission',
  regulatorShort: 'NDPC',
} as const;

/** ` (RC 1234567)`, or nothing at all when the number is not known yet. */
export const registrationLabel = LEGAL_ENTITY.rcNumber ? ` (${LEGAL_ENTITY.rcNumber})` : '';
/** ` · +234 803 000 0000`, or nothing when no phone number is published. */
export const phoneLabel = LEGAL_ENTITY.supportPhone ? ` · ${LEGAL_ENTITY.supportPhone}` : '';

/**
 * How long a rider may hold the company's commission before the automatic pause.
 * Hours now, not days — one working day to get to a bank. Must match the backend
 * (`CASH_COMMISSION_GRACE_HOURS`, default 24).
 */
export const CASH_GRACE_HOURS = 24;
/** Commission charged to the rider, separate from any payment-processor fee. */
export const RIDER_COMMISSION_PCT = 5;
/** Liability ceiling per delivery, unless the customer bought extra cover. */
export const CLAIM_CAP_NAIRA = '₦200,000';
/** How long a customer has to report a lost or damaged parcel. */
export const CLAIM_WINDOW_DAYS = 7;

export type LegalBlock =
  | { kind: 'p'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'steps'; items: string[] }
  | { kind: 'callout'; text: string };

export type LegalSection = {
  /** Anchor id — also used by the "on this page" index. */
  id: string;
  title: string;
  blocks: LegalBlock[];
};

/* ══════════════════════════════════════════════════════════════════════════════
   TERMS OF SERVICE
   ══════════════════════════════════════════════════════════════════════════ */

export const termsSections: LegalSection[] = [
  {
    id: 'about',
    title: '1. About us and these terms',
    blocks: [
      {
        kind: 'p',
        text: `${LEGAL_ENTITY.tradingName} is the trading name of ${LEGAL_ENTITY.registeredName}${registrationLabel}, a company registered in the Federal Republic of Nigeria with its registered office at ${LEGAL_ENTITY.registeredOffice}. In these terms, "we", "us" and "our" mean that company.`,
      },
      {
        kind: 'p',
        text: 'These terms are the agreement between us and anyone who uses the platform: customers who send parcels, riders who carry them, and businesses booking on behalf of their own customers. By creating an account, booking a delivery, accepting a delivery or applying to ride, you accept these terms. If you do not accept them, do not use the service.',
      },
      {
        kind: 'p',
        text: 'Our privacy policy explains what we do with personal information and forms part of this agreement. Where these terms and the privacy policy overlap, the privacy policy governs how we handle personal information.',
      },
    ],
  },
  {
    id: 'service',
    title: '2. What we do',
    blocks: [
      {
        kind: 'p',
        text: 'We operate a same-day dispatch platform. We publish a fare, match each job to an available rider, and record what happens at every step — collection, proof of collection, drop-off, proof of delivery and payment. Riders are independent contractors, not our employees or agents, and they are not a courier workforce we direct minute by minute. We do not take possession of your parcel at any point: possession passes from sender to rider to recipient.',
      },
      {
        kind: 'p',
        text: 'Because of that, we are responsible for the platform — for pricing it quotes, riders it approves, records it keeps and money it moves — and the rider is responsible for the carriage itself. Section 9 explains how that split affects claims.',
      },
      {
        kind: 'callout',
        text: 'We currently operate in Benin City, Edo State, within the service zones shown on the booking screen. A booking outside those zones will not be offered to riders.',
      },
    ],
  },
  {
    id: 'accounts',
    title: '3. Your account',
    blocks: [
      {
        kind: 'p',
        text: 'You must be at least 18 years old and able to enter a binding contract. You must give accurate details — a real name, a phone number you can answer and, for riders, genuine identity and vehicle documents — and keep them current.',
      },
      {
        kind: 'list',
        items: [
          'One account per person. Do not open a second account to get around a suspension, a cash balance or a delivery dispute.',
          'Keep your password to yourself. You are responsible for activity on your account, so tell us immediately if you think someone else has access to it.',
          'Staff accounts are created by invitation only and are subject to additional internal controls.',
          'We may ask you to verify your email address or phone number, and may restrict an unverified account to lower-risk activity until you do.',
        ],
      },
    ],
  },
  {
    id: 'fares',
    title: '4. Fares, quotes and the price you agree',
    blocks: [
      {
        kind: 'p',
        text: 'Before you pay, we show you a fare calculated from the distance between collection and drop-off and the pricing rules in force at that moment. That fare is the offer. You may either accept it, or name your own price within the negotiation window the booking screen shows; if a rider accepts your price, that is the fare, and it cannot be increased afterwards.',
      },
      {
        kind: 'p',
        text: 'Once a rider has accepted a job, the fare is fixed for that job. A rider may not demand more on the road, and you may not reduce it after collection. If a booking changes materially — a different drop-off address, a much heavier parcel, an additional stop — the job must be re-booked at a new fare rather than renegotiated on the road.',
      },
      {
        kind: 'p',
        text: 'All amounts are in Nigerian naira. Where tax or a statutory levy applies to a fare, we show it separately rather than burying it in the price.',
      },
    ],
  },
  {
    id: 'payment',
    title: '5. Paying for a delivery',
    blocks: [
      {
        kind: 'p',
        text: 'You can pay by card, bank transfer or USSD through our payment processor, Paystack, or in cash on delivery, or from wallet credit where your account has it.',
      },
      {
        kind: 'list',
        items: [
          'Card, transfer and USSD payments are processed by Paystack. We never see or store your full card number. Paystack’s own processing fee is charged by Paystack and is separate from anything we charge a rider.',
          'Cash on delivery means the rider collects the fare in cash from the recipient. The rider is accountable to us for that money.',
          `We charge riders a commission of ${RIDER_COMMISSION_PCT}% of the delivery fare, which is separate from Paystack’s processing fee and is shown to the rider on every job before they accept it.`,
          'Wallet credit is not withdrawable in cash except as a refund of a payment you made, processed under section 10.',
        ],
      },
    ],
  },
  {
    id: 'cash',
    title: '6. Cash deliveries and rider commission',
    blocks: [
      {
        kind: 'p',
        text: `When a rider collects a cash fare, that money is held for us until the rider settles our ${RIDER_COMMISSION_PCT}% commission on the job. A rider who owes commission may continue to work while the amount is within the settlement window, which is ${CASH_GRACE_HOURS} hours from the day the cash job was completed.`,
      },
      {
        kind: 'list',
        items: [
          `If commission on a cash job is still unpaid ${CASH_GRACE_HOURS} hours after that job was completed, the rider’s account is paused automatically. A paused rider can still sign in and can still see exactly what is owed, but cannot accept new delivery requests.`,
          'The pause is lifted when the amount owed is settled — by offsetting it against earnings where the platform offers that, or by transferring it to the company account shown on the cash-owed screen and sending the receipt. A transfer is applied when the office has seen the money in the bank and confirmed it; until then the debt remains, and the rider is not paused while the confirmation is pending.',
          'We send reminders by SMS and in-app notification before and during the window. Being paused an hour after the deadline should not be a surprise to anybody.',
          'Unpaid commission is a debt owed to us and may be recovered, together with reasonable recovery costs, where the amount justifies it.',
          'Disputing a cash job does not suspend the pause. Tell support, keep the money you collected, and we will adjust the ledger once we have checked the records.',
        ],
      },
      {
        kind: 'callout',
        text: 'Riders: the cash-owed screen is the single source of truth for what you owe. Screenshots and WhatsApp messages are not.',
      },
    ],
  },
  {
    id: 'delivery',
    title: '7. Booking, collection and delivery',
    blocks: [
      {
        kind: 'list',
        items: [
          'Give an address a rider can actually find, and a recipient phone number that will be answered. Failed deliveries caused by a wrong address or an unreachable recipient are chargeable.',
          'Describe the parcel honestly, and pack it so it survives a motorcycle: sealed, protected, and labelled with the recipient’s name and number.',
          'The rider photographs the parcel at collection and at delivery. That photograph is the proof that the handover happened; refusing to allow it means we cannot carry the parcel.',
          'Where our proof-of-delivery code applies, the recipient must give the code to the rider. Do not give the code to anyone before the parcel is in your hands.',
          'We give an estimated time window in good faith, not a guarantee. Traffic, weather, flooding, road closures, curfews and public order can move a delivery, and are outside our control.',
          'If nobody is available to receive the parcel, the rider will try to reach the recipient twice and then contact you. A re-delivery is a new charge; returning the parcel to the sender is a new charge.',
        ],
      },
    ],
  },
  {
    id: 'prohibited',
    title: '8. Items we do not carry',
    blocks: [
      {
        kind: 'p',
        text: 'We do not carry, and you must not book, any of the following — whether described honestly on the form or concealed:',
      },
      {
        kind: 'list',
        items: [
          'Weapons, ammunition, and anything requiring a licence we have not seen.',
          'Narcotics, controlled or psychotropic substances, and drug paraphernalia.',
          'Human remains, body parts, blood products and biological samples outside an approved medical contract.',
          'Live animals and plants requiring certification.',
          'Explosives, flammables, compressed gas, corrosives, batteries liable to short-circuit, and any hazardous material.',
          'Cash, negotiable instruments and bullion in excess of the amount stated on the booking screen.',
          'Stolen goods, counterfeit goods, ivory and other protected wildlife products.',
          'Anything whose carriage is unlawful under Nigerian law.',
        ],
      },
      {
        kind: 'p',
        text: 'We may ask what is in a parcel, refuse a booking, and inspect a parcel in the presence of the sender where we have a reasonable suspicion. A rider may refuse to carry a parcel at any point before it is sealed into the load. If you book a prohibited item, we may cancel the job, keep the fare, suspend your account, and report the matter to the police where the law requires it — and section 9 protection does not apply to it.',
      },
    ],
  },
  {
    id: 'claims',
    title: '9. If a parcel is lost or damaged',
    blocks: [
      {
        kind: 'steps',
        items: [
          `Report it within ${CLAIM_WINDOW_DAYS} days of the delivery date — from the delivery screen, or to ${LEGAL_ENTITY.supportEmail}.`,
          'Give us the delivery reference and photographs of the packaging and the item.',
          'We will check the collection and delivery photographs, the rider’s record and the chat transcript, and answer within 10 working days.',
        ],
      },
      {
        kind: 'p',
        text: `If we find that a parcel was lost or damaged while in a rider’s custody, our liability for that delivery is limited to the higher of the fare you paid and the value you declared at booking, up to a ceiling of ${CLAIM_CAP_NAIRA} per delivery. Higher-value items can be covered only under a separate written agreement — ask before you book, not after.`,
      },
      {
        kind: 'list',
        items: [
          'We are not liable for loss or damage to prohibited items, to cash above the stated limit, or to items whose declared value was understated to reduce the fare.',
          'We are not liable for indirect or consequential loss — lost profit, lost opportunity, a missed flight, a missed deadline.',
          'We are not liable where the loss was caused by the sender’s packaging, by the recipient’s refusal to accept the parcel, or by events outside our reasonable control.',
          'Nothing in these terms limits our liability for fraud, for death or personal injury caused by our negligence, or any liability that Nigerian law does not allow us to exclude — including your rights as a consumer under the Federal Competition and Consumer Protection Act 2018.',
        ],
      },
    ],
  },
  {
    id: 'cancel',
    title: '10. Cancellations and refunds',
    blocks: [
      {
        kind: 'list',
        items: [
          'Cancel before a rider accepts the job: nothing is charged, and any card payment is returned in full.',
          'Cancel after a rider has accepted and is already travelling to collection: the base fee may be retained, because a rider has spent fuel and time on your job.',
          'Cancel after collection: the full fare applies, and the parcel is returned to you at your cost.',
          'We may cancel a job and refund you in full where no rider can be found, where a rider cannot collect the parcel, or where we cannot deliver safely.',
          'Refunds of card payments are made through Paystack. They are initiated immediately and usually appear within 5–10 working days, depending on your bank. Wallet refunds are immediate.',
          'Cash paid to a rider is refunded by the rider, or by us and then recovered from the rider’s account. Cash refunds are handled by support, because cash changing hands off-platform is exactly the situation the ledger exists to prevent.',
        ],
      },
    ],
  },
  {
    id: 'riders',
    title: '11. If you ride for us',
    blocks: [
      {
        kind: 'p',
        text: 'Riders are independent contractors. Nothing in these terms creates employment, a partnership or an agency, and nothing guarantees a volume of work. You decide when to go online and which jobs to accept.',
      },
      {
        kind: 'p',
        text: 'To be approved you must provide a valid means of identification, a current driver’s licence for the class of vehicle you use, documents for the vehicle, a photograph, and the details of a next of kin or guarantor. Documents are reviewed by our rider team and kept in private storage. You must keep them current; an expired licence suspends dispatch for that account until it is renewed.',
      },
      {
        kind: 'list',
        items: [
          `Commission is ${RIDER_COMMISSION_PCT}% of each delivery fare and is shown before you accept. It is separate from any payment-processor fee and from the customer’s fare.`,
          'You are responsible for your own fuel, maintenance, insurance, taxes and pension, and for complying with every traffic law and every licensing requirement that applies to you.',
          'Wear the helmet, carry the load safely, do not carry more than the vehicle and the law allow, and do not ride under the influence of anything.',
          'Do not open a parcel, do not read documents that are not addressed to you, and do not hand a parcel to anyone other than the recipient or the person the customer has named.',
          'Cash you collect is not yours. Settle commission within the settlement window; section 6 explains what happens if you do not.',
          'Harassment, threats, discrimination, or sharing a customer’s address or number with anybody are grounds for immediate suspension.',
        ],
      },
    ],
  },
  {
    id: 'use',
    title: '12. Acceptable use',
    blocks: [
      {
        kind: 'list',
        items: [
          'Do not use the platform to commit fraud, launder money, or move goods you are not allowed to move.',
          'Do not scrape, copy, probe, overload or attempt to bypass the security of the platform, or use it to attack anything else.',
          'Do not resell access, share an account, or use someone else’s identity.',
          'Do not impersonate us, a rider or another customer, including in messages on the delivery chat.',
          'We may suspend an account immediately, without notice, where we reasonably believe there is a risk to another person, to a parcel, or to the integrity of the ledger.',
        ],
      },
    ],
  },
  {
    id: 'messages',
    title: '13. Messages, calls and tracking',
    blocks: [
      {
        kind: 'p',
        text: 'We send service messages by SMS, email and web push, and we use tracking links so that you and the recipient can follow a delivery without phoning anyone. These are part of the service, not marketing, and they are needed to deliver it.',
      },
      {
        kind: 'p',
        text: 'Calls between customers and riders are connected in-app or masked, so that neither side hands out a personal number. Delivery chats are recorded and readable by our support and operations staff for as long as the record is kept, both to resolve disputes and because the chat is our evidence of what was agreed. Do not use the chat for anything you would not want read aloud in a dispute.',
      },
      {
        kind: 'p',
        text: 'Marketing messages are sent only with consent and every one of them says how to stop them. Stopping marketing messages does not stop delivery notifications.',
      },
    ],
  },
  {
    id: 'suspend',
    title: '14. Suspending or closing an account',
    blocks: [
      {
        kind: 'list',
        items: [
          'We may suspend an account where these terms are broken, where documents are false or expired, where a commission debt is unpaid, or where there is a risk to safety or to money.',
          'A suspended account cannot sign in. Where a cash commission debt is the reason, the rider can still sign in and settle it — a pause is not a ban.',
          'You may close your account at any time by writing to us, once any money owed in either direction is settled. Some records are kept after closure, for the periods stated in the privacy policy — financial and tax records cannot be deleted on request.',
          'Closing an account does not cancel a debt, an open dispute or a claim.',
        ],
      },
    ],
  },
  {
    id: 'liability',
    title: '15. Our liability to you',
    blocks: [
      {
        kind: 'p',
        text: 'Beyond the claim cap in section 9, our total liability to you in connection with the service is limited to the total fees you paid us in the three months before the event giving rise to the claim. We are not liable for loss of profit, loss of business, loss of data caused by your own act, or any indirect loss.',
      },
      {
        kind: 'p',
        text: 'Nothing in this agreement excludes or limits liability for fraud or fraudulent misrepresentation, for death or personal injury caused by negligence, for breach of your statutory rights as a consumer, or for anything else that cannot lawfully be limited under Nigerian law.',
      },
    ],
  },
  {
    id: 'changes',
    title: '16. Changes to these terms',
    blocks: [
      {
        kind: 'p',
        text: 'We may change these terms as the service changes. Where a change materially affects your rights or how much you pay, we will tell you by email or in-app notification at least 14 days before it takes effect, and the new version will be dated on this page. Continuing to use the service after that date means you accept the change. If you do not, you may close your account before it takes effect.',
      },
    ],
  },
  {
    id: 'law',
    title: '17. Governing law and disputes',
    blocks: [
      {
        kind: 'p',
        text: `These terms are governed by the laws of the Federal Republic of Nigeria. If something goes wrong, write to ${LEGAL_ENTITY.supportEmail} first and give us 30 days to put it right — most disputes are a settlement figure, and a settlement is faster than a hearing.`,
      },
      {
        kind: 'p',
        text: `If that does not resolve it, the dispute is subject to the exclusive jurisdiction of the courts of ${LEGAL_ENTITY.jurisdiction}. Nothing here prevents you from complaining to the Federal Competition and Consumer Protection Commission, or us from applying for urgent relief where a parcel, a person or our systems are at risk.`,
      },
    ],
  },
  {
    id: 'contact',
    title: '18. Contact us',
    blocks: [
      {
        kind: 'p',
        text: `${LEGAL_ENTITY.registeredName}${registrationLabel}\n${LEGAL_ENTITY.registeredOffice}\nSupport: ${LEGAL_ENTITY.supportEmail}${phoneLabel}\nData protection: ${LEGAL_ENTITY.privacyEmail}`,
      },
      {
        kind: 'p',
        text: 'Support hours, response targets and the escalation path are in our service standard, which support will send you on request.',
      },
    ],
  },
];

/* ══════════════════════════════════════════════════════════════════════════════
   PRIVACY POLICY / NDPR
   ══════════════════════════════════════════════════════════════════════════ */

export const privacySections: LegalSection[] = [
  {
    id: 'who',
    title: '1. Who is responsible for your data',
    blocks: [
      {
        kind: 'p',
        text: `${LEGAL_ENTITY.registeredName}${registrationLabel} is the data controller for the personal information described in this policy. We are registered in Nigeria and we are subject to the Nigeria Data Protection Act 2023 and the regulations made under it.`,
      },
      {
        kind: 'p',
        text: `Questions, requests and complaints about personal data go to ${LEGAL_ENTITY.privacyEmail}. If you are unhappy with our answer you may complain to the ${LEGAL_ENTITY.regulator} (${LEGAL_ENTITY.regulatorShort}).`,
      },
    ],
  },
  {
    id: 'what',
    title: '2. What this policy covers',
    blocks: [
      {
        kind: 'p',
        text: 'This policy covers everyone whose information passes through the platform: customers, recipients, riders, riders’ next of kin, and staff. It does not cover a third-party site we link to, or a rider’s own records kept outside the platform.',
      },
    ],
  },
  {
    id: 'collect',
    title: '3. Information we collect',
    blocks: [
      {
        kind: 'p',
        text: 'We collect what the service actually needs. In practice, that is:',
      },
      {
        kind: 'list',
        items: [
          'Account details — name, email address, phone number, password (stored only as an argon2id hash), profile photograph, and whether your email or phone has been verified.',
          'Delivery details — collection and drop-off addresses and any saved places, the recipient’s name and phone number, the parcel description, parcel photographs at collection and delivery, and the proof-of-delivery record.',
          'Communications — messages exchanged in a delivery chat, call records (who called whom and when, and the duration), and notifications we sent you.',
          'Payment and money records — transaction references, amounts, method, refunds, wallet movements and rider commission. Card numbers are entered with Paystack and are never received or stored by us.',
          'Rider onboarding and compliance — identification (including your NIN), driver’s licence, vehicle documents, photograph, and the name and phone number of your next of kin or guarantor.',
          'Device and technical data — IP address, browser and device type, session records, push subscription details, and security logs of who did what.',
          'Location — the addresses you type (which are converted into coordinates by our maps provider) and, for riders, position while online and carrying a job, so the customer and our dispatch team can see the delivery moving.',
        ],
      },
      {
        kind: 'callout',
        text: 'We do not ask for your bank card details, your BVN, or your bank statement. If anyone claiming to be us asks for those, it is not us.',
      },
    ],
  },
  {
    id: 'why',
    title: '4. Why we use it, and our lawful basis',
    blocks: [
      {
        kind: 'list',
        items: [
          'To perform our contract with you — quoting a fare, matching a rider, delivering the parcel, collecting and paying money, and handling refunds and commission.',
          'To comply with the law — keeping financial and tax records, verifying rider identity before putting someone on a motorcycle with a stranger’s property, and responding to lawful requests from a competent authority.',
          'For our legitimate interests — preventing fraud and fake accounts, keeping riders and customers safe, resolving disputes with evidence, improving routes and pricing, and keeping the platform secure. We balance those interests against your rights and you may object (section 10).',
          'With your consent — marketing messages, optional push notifications, and any optional feature that asks for something extra. You can withdraw consent at any time, and withdrawing it does not affect what we did before.',
        ],
      },
    ],
  },
  {
    id: 'kyc',
    title: '5. Rider identity documents',
    blocks: [
      {
        kind: 'p',
        text: 'We require identification from riders because a rider carries other people’s property and meets customers at their homes. Those documents are treated as restricted: stored in a private object store, reachable only through short-lived signed links, and visible only to the rider-management role in our admin console. Every view and every decision on a document is written to an audit log.',
      },
      {
        kind: 'list',
        items: [
          'We collect only the documents the review requires. A rejected document is kept with the review decision so that a second reviewer can see what was wrong.',
          'We do not use rider documents for marketing, profiling or any purpose other than onboarding, compliance and safety.',
          'Rider documents are retained after the working relationship ends for the period in section 8, because a complaint or a police enquiry can arrive long after the last delivery.',
        ],
      },
    ],
  },
  {
    id: 'share',
    title: '6. Who we share it with',
    blocks: [
      {
        kind: 'p',
        text: 'We do not sell personal information, and we do not share it for advertising. We share it only as far as the service requires:',
      },
      {
        kind: 'list',
        items: [
          'The assigned rider — your first name, the collection and drop-off addresses, the parcel description, the recipient’s phone number for the duration of the job, and the delivery chat. The rider does not see your phone number: calls are connected in-app or masked.',
          'Payment processors (Paystack) — to take a payment and to refund one.',
          'Messaging providers (Termii for SMS, Resend for email) — to deliver a verification code, a delivery notification or a password reset.',
          'Hosting and storage (Supabase) — our database, file storage and backups.',
          'Mapping and geocoding (Geoapify) — the addresses you enter, to place them on a map and to price a distance.',
          'Push notification services — the browser’s own push service, to deliver a notification to your device.',
          'Professional advisers, auditors and insurers, where necessary and under a duty of confidence.',
          'A regulator, court or law-enforcement body where the law requires it, or where we are defending a legal claim. Where we are allowed to tell you, we will.',
          'A buyer or successor, if the business is sold or merged — with the same protections, and with notice to you.',
        ],
      },
      {
        kind: 'p',
        text: 'Every processor above acts on our written instructions and is bound to confidentiality and security obligations. We do not allow any of them to use your information for their own purposes, beyond what their own regulation requires.',
      },
    ],
  },
  {
    id: 'transfers',
    title: '7. Storage outside Nigeria',
    blocks: [
      {
        kind: 'p',
        text: 'Our database, file storage and backups are hosted by Supabase in the London region of the United Kingdom. Our messaging, mapping and payment providers also process data outside Nigeria. That means your information is transferred outside Nigeria, and we rely on the transfer conditions in the Nigeria Data Protection Act — a written processor agreement with each provider, contractual protections that require a level of protection comparable to Nigerian law, and a record of the transfer.',
      },
      {
        kind: 'p',
        text: `If you want to know which countries your data reaches, or the safeguards that apply, write to ${LEGAL_ENTITY.privacyEmail} and we will tell you in writing.`,
      },
    ],
  },
  {
    id: 'retention',
    title: '8. How long we keep it',
    blocks: [
      {
        kind: 'list',
        items: [
          'Account details — while your account is open, then 12 months after closure, so a dispute or a comeback can still be answered.',
          'Delivery records and money records — 7 years, because financial and tax records must be kept.',
          'Parcel and proof-of-delivery photographs — 24 months after delivery.',
          'Delivery chats — 12 months after the delivery.',
          'Rider identity documents — 7 years after the working relationship ends.',
          'Security, audit and access logs — 12 months.',
          'Push subscriptions and device tokens — until you turn notifications off or the token stops working.',
          'Backups — rolling 30 days, after which an older copy no longer exists anywhere.',
        ],
      },
      {
        kind: 'p',
        text: 'When a period ends we delete the data or make it anonymous so it can no longer be linked to you. We keep a small amount of information for longer only where a legal obligation, a live dispute or a fraud investigation requires it.',
      },
    ],
  },
  {
    id: 'security',
    title: '9. How we protect it',
    blocks: [
      {
        kind: 'list',
        items: [
          'Passwords are stored only as argon2id hashes — never in a form anyone can read, including us.',
          'Traffic to the platform is encrypted in transit (TLS). Rider documents and delivery photographs sit in a private bucket, served only through short-lived signed links.',
          'Staff access is role-based and least-privilege: a support agent cannot read rider documents, and every privileged action is written to an audit log that cannot be edited from the console.',
          'Sessions can be revoked centrally, which is what happens immediately when an account is suspended or a password is reset.',
          'We take backups, and we test that a backup restores rather than merely exists.',
        ],
      },
      {
        kind: 'p',
        text: 'No system is perfect. We will not pretend otherwise, and section 11 explains what we do when something goes wrong.',
      },
    ],
  },
  {
    id: 'rights',
    title: '10. Your rights',
    blocks: [
      {
        kind: 'p',
        text: 'Under the Nigeria Data Protection Act you have the right to:',
      },
      {
        kind: 'list',
        items: [
          'be told what we hold about you, and be given a copy of it;',
          'have inaccurate information corrected;',
          'have your information deleted, where no legal obligation requires us to keep it;',
          'restrict or object to processing based on our legitimate interests, including a direct-marketing objection, which we will always honour;',
          'receive your information in a structured, machine-readable form, or have it sent to another controller where that is technically possible;',
          'withdraw consent you gave earlier;',
          'complain to the Nigeria Data Protection Commission.',
        ],
      },
      {
        kind: 'steps',
        items: [
          `Write to ${LEGAL_ENTITY.privacyEmail} from the address on your account, and tell us what you want and, for a copy, what period it covers.`,
          'We may ask you to confirm your identity, because handing someone else your delivery history would be the breach we are trying to prevent.',
          'We answer within 30 days. If a request is unusually complex we will tell you within that period why it will take longer.',
        ],
      },
      {
        kind: 'p',
        text: 'Deletion has honest limits: we cannot delete a payment record while tax law requires us to keep it, and we cannot delete a rider’s identity documents while a complaint about that rider is open. Where we refuse, we will say exactly which obligation we are relying on.',
      },
    ],
  },
  {
    id: 'breach',
    title: '11. If something goes wrong',
    blocks: [
      {
        kind: 'p',
        text: `If personal information is lost, exposed or accessed without authority, we investigate immediately, contain it, and record what happened. Where the breach is likely to result in a risk to your rights, we notify the ${LEGAL_ENTITY.regulator} within 72 hours of becoming aware of it, and we notify you without undue delay where the risk to you is high — what happened, what it means for you, and what you should do.`,
      },
      {
        kind: 'p',
        text: 'We do not wait for a legal threshold before telling you something that affects your money or your safety.',
      },
    ],
  },
  {
    id: 'cookies',
    title: '12. Cookies and local storage',
    blocks: [
      {
        kind: 'p',
        text: 'We use the minimum the platform needs to work: a session token kept in your browser’s local storage so you stay signed in, your portal and display preferences, a push subscription if you turn notifications on, and security records on the server. We do not run advertising cookies, we do not run cross-site tracking pixels, and we do not sell audience data. If we ever add analytics that identifies individuals rather than counting anonymous events, this policy will say so before it happens.',
      },
      {
        kind: 'p',
        text: 'You can clear local storage in your browser at any time; you will simply be signed out.',
      },
    ],
  },
  {
    id: 'automated',
    title: '13. Automated decisions',
    blocks: [
      {
        kind: 'list',
        items: [
          'The fare is calculated from distance and the pricing rules in force. The pricing rules are published in the admin console, and a human sets them.',
          'Riders are matched by distance, availability and load capacity. A customer is never ranked or priced differently because of who they are.',
          'A rider whose cash commission is unpaid beyond the settlement window is paused automatically. That is an automated decision with a real effect, so it is reversible: finance staff can review it, and every pause is recorded with the amount and the date. If you believe a pause is wrong, contact support and a person will look at it.',
          'We may use automated checks to spot fake accounts and suspicious payments. A check that blocks an account is reviewed by a person before the account is closed.',
        ],
      },
    ],
  },
  {
    id: 'children',
    title: '14. Children',
    blocks: [
      {
        kind: 'p',
        text: 'The service is for people aged 18 and over. We do not knowingly collect information from anyone under 18. If you believe a minor has an account, write to our privacy address and we will close it and delete the information.',
      },
    ],
  },
  {
    id: 'changes',
    title: '15. Changes and contact',
    blocks: [
      {
        kind: 'p',
        text: 'We will date every version of this policy on this page. Where a change materially affects what we collect or who we share it with, we will notify you by email or in-app before it takes effect.',
      },
      {
        kind: 'p',
        text: `Data protection contact: ${LEGAL_ENTITY.privacyEmail}\nGeneral support: ${LEGAL_ENTITY.supportEmail}${phoneLabel}\n${LEGAL_ENTITY.registeredName}, ${LEGAL_ENTITY.registeredOffice}`,
      },
    ],
  },
];
