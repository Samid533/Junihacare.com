export type Locale = 'en' | 'bn';

export interface TranslationDictionary {
  nav: {
    home: string;
    shop: string;
    categories: string;
    skinTypes: string;
    skinConcerns: string;
    brands: string;
    combos: string;
    newArrivals: string;
    bestSellers: string;
    about: string;
    contact: string;
    skinGuide: string;
    trackOrder: string;
    admin: string;
    bag: string;
    account: string;
    search: string;
    explore: string;
  };
  hero: {
    locationTag: string;
    subtitleDefault: string;
    shopCta: string;
    skinMatchCta: string;
    popularDepartments: string;
    featuredEdit: string;
    browseNow: string;
    trust1Title: string;
    trust1Sub: string;
    trust2Title: string;
    trust2Sub: string;
    trust3Title: string;
    trust3Sub: string;
    trust4Title: string;
    trust4Sub: string;
  };
  catalog: {
    kicker: string;
    title: string;
    showing: string;
    of: string;
    authenticItems: string;
    searchPlaceholder: string;
    brandSkinFilters: string;
    saved: string;
    addToBag: string;
    soldOut: string;
    resetAll: string;
    noMatchesTitle: string;
    noMatchesSub: string;
  };
  combos: {
    kicker: string;
    title: string;
    subtitle: string;
    saveLabel: string;
    addCombo: string;
  };
  account: {
    title: string;
    guestNote: string;
    signInTab: string;
    registerTab: string;
    signOut: string;
    savedAddresses: string;
    myOrders: string;
    wishlistCount: string;
  };
  tracker: {
    kicker: string;
    title: string;
    subtitle: string;
    findOrder: string;
    recentOrders: string;
    printReceipt: string;
  };
  footer: {
    tagline: string;
    departments: string;
    shopLinks: string;
    customerCare: string;
    policies: string;
    concierge: string;
    rights: string;
  };
}

export const TRANSLATIONS: Record<Locale, TranslationDictionary> = {
  en: {
    nav: {
      home: 'Home',
      shop: 'Shop All',
      categories: 'Categories',
      skinTypes: 'Shop by Skin Type',
      skinConcerns: 'Shop by Skin Concern',
      brands: 'Brands',
      combos: 'Combo Offers',
      newArrivals: 'New Arrivals',
      bestSellers: 'Best Sellers',
      about: 'About Us',
      contact: 'Contact Us',
      skinGuide: 'Beauty Tips',
      trackOrder: 'Track Order',
      admin: 'Admin',
      bag: 'Bag',
      account: 'Account',
      search: 'Search',
      explore: 'Explore',
    },
    hero: {
      locationTag: 'Authentic Global Beauty, Trusted Every Day · Bangladesh',
      subtitleDefault:
        'Find your beauty essentials among curated Korean skincare and global beauty favorites—batch-verified and thoughtfully selected for Bangladesh’s warm climate.',
      shopCta: 'Find Your Beauty Essentials',
      skinMatchCta: 'Your Beauty, Your Routine',
      popularDepartments: 'A Little Love for Your Skin',
      featuredEdit: 'Discover Your Skincare Favorites',
      browseNow: 'Browse Now',
      trust1Title: '100% Authentic',
      trust1Sub: 'Batch-code verified direct imports',
      trust2Title: 'Dhaka & Nationwide',
      trust2Sub: '24h Dhaka express · 48–72h BD',
      trust3Title: 'Flexible Payment',
      trust3Sub: 'Cash on Delivery & Online Pay',
      trust4Title: 'Warm & Friendly Care',
      trust4Sub: 'Lightweight textures for our climate',
    },
    catalog: {
      kicker: 'Your Beauty, Your Routine',
      title: 'Discover Your Skincare Favorites',
      showing: 'Showing',
      of: 'of',
      authenticItems: 'authentic essentials',
      searchPlaceholder: 'Search serums, lip tints, brands, or niacinamide...',
      brandSkinFilters: 'Brand & Skin Filters',
      saved: 'Wishlist',
      addToBag: 'Add to Bag',
      soldOut: 'Sold Out',
      resetAll: 'Reset All',
      noMatchesTitle: 'No matching beauty essentials found',
      noMatchesSub:
        'Try clearing one of your skin type, brand, or search filters to explore our full shelf.',
    },
    combos: {
      kicker: 'A Little Love for Your Skin',
      title: 'Signature Ritual Combos',
      subtitle: 'Pair complementary daily essentials at a gentle bundle privilege.',
      saveLabel: 'Save',
      addCombo: 'Add Combo Set to Bag',
    },
    account: {
      title: 'My Juniha Account',
      guestNote: 'Sign in for faster checkout & order history, or continue anytime as a guest.',
      signInTab: 'Sign In',
      registerTab: 'Create Account',
      signOut: 'Sign Out',
      savedAddresses: 'Saved Delivery Details',
      myOrders: 'Your Orders',
      wishlistCount: 'Saved Wishlist Items',
    },
    tracker: {
      kicker: 'Live Fulfillment Lookup',
      title: 'Track Your Juniha Care Order',
      subtitle:
        'Enter your Order ID (for example JC-1042) or your checkout mobile number to inspect live packing and courier milestones.',
      findOrder: 'Find Order',
      recentOrders: 'Recent orders:',
      printReceipt: 'Print Receipt',
    },
    footer: {
      tagline: 'Authentic Global Beauty, Trusted Every Day',
      departments: 'Categories',
      shopLinks: 'Discover',
      customerCare: 'Customer Care',
      policies: 'Policies & Info',
      concierge: 'Dhaka Concierge',
      rights: 'All rights reserved.',
    },
  },
  bn: {
    nav: {
      home: 'হোম',
      shop: 'সব পণ্য',
      categories: 'ক্যাটাগরি',
      skinTypes: 'ত্বকের ধরন',
      skinConcerns: 'ত্বকের সমাধান',
      brands: 'ব্র্যান্ডস',
      combos: 'কম্বো অফার',
      newArrivals: 'নতুন পণ্য',
      bestSellers: 'বেস্ট সেলার',
      about: 'আমাদের সম্পর্কে',
      contact: 'যোগাযোগ',
      skinGuide: 'বিউটি টিপস',
      trackOrder: 'অর্ডার ট্র্যাক',
      admin: 'অ্যাডমিন',
      bag: 'ব্যাগ',
      account: 'অ্যাকাউন্ট',
      search: 'খুঁজুন',
      explore: 'আরও দেখুন',
    },
    hero: {
      locationTag: 'খাঁটি আন্তর্জাতিক বিউটি, প্রতিদিনের বিশ্বস্ত সঙ্গী · বাংলাদেশ',
      subtitleDefault:
        'কোরিয়ান, ফ্রেঞ্চ ও আমেরিকান আসল স্কিনকেয়ার এবং কসমেটিকস—সরাসরি ব্যাচ-কোড যাচাইকৃত ও বাংলাদেশের আবহাওয়ার উপযোগী ফর্মুলায় কিউরেটেড।',
      shopCta: 'প্রিয় বিউটি পণ্য খুঁজুন',
      skinMatchCta: 'আপনার রুটিন সাজান',
      popularDepartments: 'ত্বকের জন্য একটু ভালোবাসা',
      featuredEdit: 'স্কিনকেয়ার ফেভারিটস',
      browseNow: 'এখনই দেখুন',
      trust1Title: '১০০% আসল পণ্য',
      trust1Sub: 'ব্যাচ-কোড যাচাইকৃত ইমপোর্ট',
      trust2Title: 'ঢাকা ও সারাদেশে ডেলিভারি',
      trust2Sub: 'ঢাকায় ২৪ ঘণ্টা · সারাদেশে ৪৮–৭২ ঘণ্টা',
      trust3Title: 'সহজ পেমেন্ট সুবিধা',
      trust3Sub: 'ক্যাশ অন ডেলিভারি ও অনলাইন পেমেন্ট',
      trust4Title: 'আর্দ্র আবহাওয়া উপযোগী',
      trust4Sub: 'হালকা ও আরামদায়ক টেক্সচার',
    },
    catalog: {
      kicker: 'আপনার বিউটি, আপনার রুটিন',
      title: 'স্কিনকেয়ার ও কসমেটিকস কালেকশন',
      showing: 'দেখানো হচ্ছে',
      of: 'এর মধ্যে',
      authenticItems: 'টি আসল পণ্য',
      searchPlaceholder: 'সিরাম, লিপ টিন্ট, ব্র্যান্ড বা উপাদান লিখুন...',
      brandSkinFilters: 'ব্র্যান্ড ও স্কিন ফিল্টার',
      saved: 'উইশলিস্ট',
      addToBag: 'ব্যাগে যোগ করুন',
      soldOut: 'স্টক শেষ',
      resetAll: 'রিসেট করুন',
      noMatchesTitle: 'কোনো মিল পাওয়া যায়নি',
      noMatchesSub: 'সম্পূর্ণ কালেকশন দেখতে অনুগ্রহ করে ফিল্টার পরিবর্তন বা রিসেট করুন।',
    },
    combos: {
      kicker: 'কিউরেটেড কম্বো সেট',
      title: 'বিশেষ কম্বো অফার',
      subtitle: 'একসাথে দুটি মানানসই স্কিনকেয়ার পণ্য নিন বিশেষ সাশ্রয়ে।',
      saveLabel: 'সাশ্রয়',
      addCombo: 'কম্বো সেট ব্যাগে যোগ করুন',
    },
    account: {
      title: 'আমার জুনিহা অ্যাকাউন্ট',
      guestNote: 'দ্রুত চেকআউট ও অর্ডার হিস্ট্রির জন্য সাইন ইন করুন, অথবা গেস্ট হিসেবে অর্ডার করুন।',
      signInTab: 'সাইন ইন',
      registerTab: 'নতুন অ্যাকাউন্ট',
      signOut: 'সাইন আউট',
      savedAddresses: 'সংরক্ষিত ডেলিভারি ঠিকানা',
      myOrders: 'আপনার অর্ডারসমূহ',
      wishlistCount: 'পছন্দের তালিকা',
    },
    tracker: {
      kicker: 'লাইভ অর্ডার ট্র্যাকিং',
      title: 'আপনার অর্ডার ট্র্যাক করুন',
      subtitle:
        'আপনার অর্ডার আইডি (যেমন JC-1042) অথবা মোবাইল নম্বর দিয়ে প্যাকিং ও ডেলিভারির সর্বশেষ অবস্থা দেখুন।',
      findOrder: 'অর্ডার খুঁজুন',
      recentOrders: 'সাম্প্রতিক অর্ডার:',
      printReceipt: 'রসিদ প্রিন্ট করুন',
    },
    footer: {
      tagline: 'খাঁটি আন্তর্জাতিক বিউটি, প্রতিদিনের বিশ্বস্ত সঙ্গী',
      departments: 'ক্যাটাগরি',
      shopLinks: 'কালেকশন',
      customerCare: 'কাস্টমার কেয়ার',
      policies: 'নীতিমালা ও তথ্য',
      concierge: 'ঢাকা কনসিয়ার্জ',
      rights: 'সর্বস্বত্ব সংরক্ষিত।',
    },
  },
};
