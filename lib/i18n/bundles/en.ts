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
} as const;

export type Bundle = typeof en;
