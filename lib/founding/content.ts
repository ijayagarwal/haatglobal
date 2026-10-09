/**
 * The First Hundred — page copy.
 *
 * Kept out of the component so the argument can be read and edited as an
 * argument, without JSX in the way. This page has one job: convince a maker
 * who has never exported that the wall in front of them is one somebody else
 * will climb.
 *
 * Every claim here is one the platform can actually keep. The programme is a
 * real cohort with a real cap, so the scarcity is stated as a fact and never
 * dressed as a countdown — no timer, no "spots left", nothing that would make
 * a maker decide in a hurry rather than decide well.
 */

export const COHORT_SIZE = 100;

/** The wall, named honestly. Each of these is a real reason makers don't export. */
export const BARRIERS = [
  {
    label: "The paperwork",
    body: "IEC. GST with a letter of undertaking. AD code with your bank. HS codes on every item, a commercial invoice per parcel, a packing list that matches it exactly. Get one wrong and the box sits in a customs shed.",
  },
  {
    label: "The money",
    body: "A buyer in Ohio pays in dollars. You bank in rupees. Between the two sit foreign-remittance rules, conversion spreads, and a settlement that most gateways will not do for a workshop of four.",
  },
  {
    label: "The distance",
    body: "A parcel that goes missing in Frankfurt is not a parcel you can go and find. Neither is a return. Handling either from a workshop in Bhuj means answering emails at two in the morning in a language that is not yours.",
  },
] as const;

/** The division of labour, stated plainly enough to be checkable. */
export const DIVISION = {
  maker: [
    "Make the work, to the standard you already hold yourself to.",
    "Photograph it, or let us photograph it for you.",
    "Pack each order and hand it to the carrier we book.",
    "Tell us honestly what you can produce and by when.",
  ],
  haat: [
    "Export paperwork, HS classification, and customs clearance.",
    "A storefront in the buyer's language, priced in their currency.",
    "Duties calculated and shown before they pay, not demanded at their door.",
    "Payment collected abroad, settled to your Indian bank in rupees.",
    "Returns handled through us, so a dispute is never yours to chase.",
    "Your story on your own page, under your own name.",
  ],
} as const;

/** Who we're looking for. Breadth is the point — the bar is the work, not the size. */
export const PROFILES = [
  {
    title: "The individual artisan",
    body: "One pair of hands, one craft, often generations deep. No website, no English, no idea what an HS code is. If the work is exceptional, none of that matters.",
  },
  {
    title: "The family workshop",
    body: "Four to twenty people, one roof, one discipline. Already supplying domestic buyers and quietly better than most of what reaches the export market.",
  },
  {
    title: "The D2C brand",
    body: "You have built a following in India, your packaging is right, your unit economics work. What you don't have is a route abroad that doesn't eat the margin.",
  },
  {
    title: "The established exporter",
    body: "You already ship containers, usually under someone else's label. This is the cohort where you stop being an anonymous supplier and start being a name.",
  },
] as const;

/** The bar. Written so an applicant can self-assess honestly before applying. */
export const CRITERIA = [
  {
    title: "The work has to be genuinely good",
    body: "Not merely authentic, and not merely handmade. Good enough that a buyer who has never heard of your town would choose it over the alternative in front of them.",
  },
  {
    title: "Made in India",
    body: "Every piece. haat is export-only and that is the whole proposition; there is no route in for goods finished elsewhere.",
  },
  {
    title: "You can repeat it",
    body: "One exceptional piece is a gift. A hundred consistent ones is a business. We need to know which we are looking at.",
  },
  {
    title: "You will answer the phone",
    body: "The single strongest predictor of whether a seller succeeds here. A buyer eight thousand kilometres away is trusting a stranger; the sellers who reply within a day are the ones who get asked again.",
  },
] as const;

/** What actually happens after the form. Timings we can hold to. */
export const PROCESS = [
  {
    step: "01",
    title: "You apply",
    body: "The form below. Fifteen minutes, no account, nothing to upload. Written so you can answer it from a phone in a workshop.",
  },
  {
    step: "02",
    title: "We read it",
    body: "A person reads every application. If your work is a fit, you hear from us within two weeks — and if it is not, you hear that too, rather than nothing.",
  },
  {
    step: "03",
    title: "A conversation and a sample",
    body: "A call in your language, and one piece posted to us so we can hold what you make. This is where most of the decision happens.",
  },
  {
    step: "04",
    title: "We do the paperwork",
    body: "IEC, LUT, AD code, bank setup, listings, photography. You keep making while we clear the wall. Then your shop opens in seventy-five countries at once.",
  },
] as const;

/** The questions a sceptical maker actually asks. Answered without hedging. */
export const QUESTIONS = [
  {
    q: "What does it cost?",
    a: "Nothing to apply and nothing to join. You set your price and receive all of it — haat adds its marketplace margin on top for the buyer, shown to you before you list a single item. There is no listing fee, no subscription, and no charge for the export paperwork we handle.",
  },
  {
    q: "Do I need GST or an IEC already?",
    a: "No. Many of the makers we most want have neither. Getting them is part of what we do with the cohort — say so on the form and it counts against you not at all.",
  },
  {
    q: "I don't speak English well. Is that a problem?",
    a: "No. Onboarding happens in your language, and your listings are written for you. Your story is published in your words.",
  },
  {
    q: "What if I'm not selected?",
    a: "You can still sell on haat — the first hundred is a programme with hands-on support attached, not the only door in. And a cohort of a hundred loses people; a strong application that misses stays on the list.",
  },
  {
    q: "Why only a hundred?",
    a: "Because the support is real. Filing someone's paperwork, photographing their work, and picking up the phone when a shipment sticks does not scale to a thousand people at once. A hundred is what we can do properly.",
  },
] as const;
