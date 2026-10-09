/**
 * English resource bundle — the source of truth for all UI copy.
 *
 * Organised by domain. Every user-visible string should live here and be read
 * via t(). Interpolation tokens use {braces}, e.g. "Hello, {name}".
 *
 * Adoption is incremental (per the Phase-1 plan): new surfaces use t() from
 * the start; existing hardcoded strings migrate over time. This bundle is the
 * shape the Hindi/Arabic/etc. bundles mirror in Phase 1.5/2.
 */

export const en = {
  common: {
    appName: "haat",
    tagline: "India's marketplace, to the world.",
    bringThisHome: "Bring this home",
    continue: "Continue",
    back: "Back",
    save: "Save",
    cancel: "Cancel",
    loading: "Loading…",
    signIn: "Sign in",
    signOut: "Sign out",
    signUp: "Create account",
  },
  noSurprises: {
    pill: "Shipping & duties included — no surprises at delivery",
    dutiesMayApply: "Duties may apply at delivery",
  },
  nav: {
    categories: "Categories",
    stories: "Stories",
    collections: "Collections",
    b2b: "Business",
    search: "Search",
    account: "Account",
    cart: "Cart",
  },
  auth: {
    signupTitle: "Create your account",
    signupSubtitle: "Buy authentic, made-in-India products — one honest price, shipped worldwide.",
    loginTitle: "Welcome back",
    loginSubtitle: "Sign in to continue to haat.",
    orWithEmail: "or with email",
    emailLabel: "Email",
    passwordLabel: "Password",
    nameLabel: "Name",
    checkEmail: "Check your email to confirm your account, then sign in.",
    magicLinkSent: "Check your email for a sign-in link.",
    invalidCredentials: "Email or password is incorrect.",
    alreadyHaveAccount: "Already have an account?",
    newToHaat: "New to haat?",
  },
  seller: {
    onboarding: {
      startTitle: "Start selling on haat",
      startSubtitle:
        "Reach buyers in 75+ countries. We handle the language, compliance, and logistics — you make.",
      stepOf: "Step {current} of {total}",
      whatYouNeed: "What you'll need",
      acceptTerms: "I accept haat's Seller Terms.",
      createAccount: "Create seller account",
      checkEmail: "Check your email to confirm, then continue setting up your shop.",
    },
    dashboard: {
      greetingMorning: "Good morning, {name}.",
      greetingAfternoon: "Good afternoon, {name}.",
      greetingEvening: "Good evening, {name}.",
      allCaughtUp: "All caught up. Time for chai.",
    },
  },
  footer: {
    newsletterPrompt:
      "The haat journal — one editorial email every other Sunday. New makers, new pieces, the story behind each. No promotions.",
    subscribe: "Subscribe",
    madeInIndia: "Every product made in India. Shipping worldwide, with care.",
  },
  emptyStates: {
    searchNoResults: "This corner of the haat is quiet today.",
    cartEmpty: "Your cart is waiting to be filled.",
    sellerNoOrders: "Your first order will arrive soon.",
    noReviews: "Be the first to share what you think.",
  },
  errors: {
    generic: "Something went sideways. Try once more?",
    network: "Hmm, we lost our connection for a moment. Try once more?",
    notFound: "This page seems to have wandered off.",
    paymentDeclined:
      "Your bank declined this payment. This sometimes happens with international transactions — try a different card, or check your bank app.",
  },
  ambassadors: {
    kicker: "Ambassadors of haat",
    heroTitle: "Bring India's makers to the people you know.",
    heroBody:
      "Share pieces you love from India's finest makers. Earn {rate} of the maker's price on every order that comes through you — or resell at your own price and keep the difference. We handle payment, shipping, customs and returns.",
    applyCta: "Apply to become an ambassador",
    dashboardCta: "Go to your ambassador studio",
    signInToApply: "Sign in to apply",
    howTitle: "Two ways to earn",
    shareTitle: "Share & earn",
    shareBody:
      "Share any piece, collection or the whole haat with your link. When someone buys within {days} days of tapping it, you earn {rate} of the maker's price on everything in their order.",
    resellTitle: "Resell at your price",
    resellBody:
      "Pick a piece, set your own selling price above haat's, and share your personal page. Your buyer pays your price on haat; you keep your margin plus your {rate} commission. No stock, no packing, no chasing payments.",
    whyTitle: "Why ambassadors choose haat",
    whyMakers: "Every maker verified in person, every piece made in India.",
    whyPayments: "Buyers pay securely online; their money is protected until the piece arrives.",
    whyShipping: "We ship to 75+ countries with duties shown upfront — no surprise charges.",
    whyPayouts:
      "Earnings are confirmed once the piece is delivered and paid to your bank, UPI or PayPal.",
    exampleTitle: "What one sale earns",
    exampleBody:
      "A maker prices a hand-woven stole at {makerPrice}. Buyers see {listPrice}. You earn {commission} when someone buys through your link — or, resell it at {resalePrice} and earn {resaleTotal}.",
    faqTitle: "Questions",
    faqWhoQ: "Who can become an ambassador?",
    faqWhoA:
      "Anyone who loves well-made things and has people who trust their taste — creators, stylists, boutique owners, community organisers, the friend everyone asks. We review every application to keep the programme worthy of the makers.",
    faqWhenQ: "When do I get paid?",
    faqWhenA:
      "An earning is confirmed once the piece is delivered and the buyer's return window closes (usually 7–10 days after delivery). Confirmed earnings above {minimum} are paid out monthly.",
    faqCostQ: "Does it cost my buyers more?",
    faqCostA:
      "Not with a share link — they pay haat's normal price, and your commission comes out of haat's margin. With a resale page they pay the price you set, which you choose and can see.",
    faqSelfQ: "Can I earn on my own orders?",
    faqSelfA:
      "No — commissions are for buyers you bring to haat. Purchases from your own account or email don't earn.",
    applyTitle: "Apply to the Ambassadors of haat",
    applyBody:
      "Tell us a little about you and the people you'd share with. We read every application and reply within a few days.",
    applyName: "Name to show buyers",
    applyCountry: "Country",
    applyCity: "City",
    applyChannels: "Where will you share?",
    applyAudience: "Roughly how many people do you reach?",
    applyLinks: "Links to your profiles, shop or community (optional)",
    applyPitch: "How will you introduce haat to them?",
    applyTerms:
      "I agree to the ambassador terms: honest recommendations, no spam, no paid ads on haat's name, and no earning on my own purchases.",
    applySubmit: "Send application",
    statusPending: "Your application is with us",
    statusPendingBody:
      "We review every application personally and usually reply within a few days. You'll get a notification the moment it's decided.",
    statusRejected: "Your application wasn't approved this time",
    statusPaused: "Your ambassador account is paused",
    statusPausedBody:
      "Your links still work for buyers, but new orders aren't earning right now. Contact support if you'd like to talk it through.",
  },
  browse: {
    refine: "Refine",
    pieces: "{count} pieces",
    onePiece: "1 piece",
    updating: "Updating…",
    filtersButton: "Filters",
    filtersButtonActive: "Filters · {count}",
    apply: "Show results",
    clearAll: "Clear all",
    sort: "Sort",
    sortRelevance: "Best match",
    sortRecent: "New arrivals",
    sortPopular: "Most popular",
    sortPriceAsc: "Price · low to high",
    sortPriceDesc: "Price · high to low",
    sortRecommended: "Recommended",
    buying: "How you're buying",
    buyingAny: "Any way",
    buyingSimple: "Single pieces",
    buyingSimpleHint: "Add to cart and check out",
    buyingBulk: "Bulk quotes",
    buyingBulkHint: "Makers who quote for larger orders",
    buyingWholesale: "Wholesale only",
    buyingWholesaleHint: "Makers who sell in bulk only",
    moq: "Minimum order up to",
    moqAny: "Any quantity",
    moqUnits: "{count} units",
    availability: "Availability",
    availabilityAny: "Any",
    availabilityReady: "Ready to ship",
    availabilityMadeToOrder: "Made to order",
    price: "Price",
    priceMin: "Min",
    priceMax: "Max",
    priceUnder: "Under {max}",
    priceOver: "{min}+",
    priceBetween: "{min}–{max}",
    madeIn: "Made in",
    madeInAny: "Anywhere in India",
    madeInChip: "Made in {state}",
    gi: "GI Tag certified only",
    giChip: "GI certified",
    trust: "Trust & provenance",
    tierVerified: "haat verified",
    tierTrade: "haat trade",
    tierNew: "New on haat",
    shipsToChip: "Ships to {country}",
    moqChip: "Minimum ≤ {count} units",
    removeFilter: "Remove filter: {label}",
    activeFilters: "Active filters",
  },
  product: {
    specsTitle: "Details",
    specsWeight: "Weight",
    specsSize: "Size",
    specsShipsFrom: "Ships from",
    specsShipsFromValue: "{place}, India",
  },
} as const;

export type Bundle = typeof en;
