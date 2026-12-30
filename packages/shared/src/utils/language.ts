import { BRAND, WALLET_NAME, CASH_NAME, CREDITS_NAME } from '../constants/brand';

export type Language = 'en' | 'ta';

export const TRANSLATIONS: Record<string, { en: string; ta: string }> = {
  mens_salon: { en: "Men's Salon", ta: 'ஆண்கள் சலூன்' },
  womens_salon: { en: "Women's Salon", ta: 'பெண்கள் அழகு நிலையம்' },
  unisex_salon: { en: 'Unisex Salon', ta: 'அனைவருக்குமான சலூன்' },
  all_salons: { en: 'All Salons', ta: 'அனைத்து சலூன்கள்' },
  unclassified_salon: { en: 'Unclassified Salon', ta: 'வகைப்படுத்தப்படாத சலூன்' },
  all: { en: 'All', ta: 'அனைத்தும்' },
  men: { en: 'Men', ta: 'ஆண்கள்' },
  women: { en: 'Women', ta: 'பெண்கள்' },
  unisex: { en: 'Unisex', ta: 'இருபாலர்' },
  gender: { en: 'Gender', ta: 'பாலினம்' },
  male: { en: 'Male', ta: 'ஆண்' },
  female: { en: 'Female', ta: 'பெண்' },
  'gender.label': { en: 'Gender', ta: 'பாலினம்' },
  'gender.male': { en: 'Male', ta: 'ஆண்' },
  'gender.female': { en: 'Female', ta: 'பெண்' },
  'gender.all': { en: 'All Genders', ta: 'அனைத்து பாலினங்களும்' },
  all_genders: { en: 'All Genders', ta: 'அனைத்து பாலினங்களும்' },
  create_account: { en: 'Create Account', ta: 'கணக்கை உருவாக்கு' },
  account_type: { en: 'Account Type', ta: 'கணக்கு வகை' },
  full_name: { en: 'Full Name', ta: 'முழுப் பெயர்' },
  email_address: { en: 'Email Address', ta: 'மின்னஞ்சல் முகவரி' },
  phone_number: { en: 'Phone Number', ta: 'கைபேசி எண்' },
  temporary_password: { en: 'Temporary Password', ta: 'தற்காலிக கடவுச்சொல்' },
  select_salon: { en: 'Select Salon', ta: 'சலூனைத் தேர்ந்தெடுக்கவும்' },
  'gender.select_prompt': { en: 'Please select a gender.', ta: 'பாலினத்தைத் தேர்ந்தெடுக்கவும்.' },
  'gender.optional': { en: 'Gender', ta: 'பாலினம்' },
  'gender.prefer_not_to_say': { en: 'Unspecified', ta: 'குறிப்பிடப்படவில்லை' },
  'gender.required': {
    en: 'Please select your gender.',
    ta: 'உங்கள் பாலினத்தைத் தேர்வு செய்யவும்.'
  },
  customer_demographics: {
    en: 'Customer Demographics',
    ta: 'வாடிக்கையாளர் விவரப் பகுப்பாய்வு'
  },
  unspecified: { en: 'Unspecified', ta: 'குறிப்பிடப்படவில்லை' },
  total_customers: { en: 'Total Customers', ta: 'மொத்த வாடிக்கையாளர்கள்' },
  male_customers: { en: 'Male Customers', ta: 'ஆண் வாடிக்கையாளர்கள்' },
  female_customers: { en: 'Female Customers', ta: 'பெண் வாடிக்கையாளர்கள்' },
  new_registrations: { en: 'New Registrations', ta: 'புதிய பதிவுகள்' },
  customer_analytics: { en: 'Customer Analytics', ta: 'வாடிக்கையாளர் பகுப்பாய்வு' },
  salon_categories: { en: 'Salon Categories', ta: 'சலூன் வகைகள்' },
  view_analytics: { en: 'View Analytics', ta: 'பகுப்பாய்வைப் பார்க்கவும்' },
  completed_bookings: { en: 'Completed Bookings', ta: 'நிறைவடைந்த முன்பதிவுகள்' },
  common_services: { en: 'Common Services', ta: 'பொதுவான சேவைகள்' },
  select_services: { en: 'Select Services', ta: 'சேவைகளைத் தேர்வு செய்யவும்' },
  select_stylist: { en: 'Select Stylist', ta: 'சேவையாளரைத் தேர்வு செய்யவும்' },
  book_appointment: { en: 'Book Appointment', ta: 'முன்பதிவு செய்யவும்' },
  join_queue: { en: 'Join Queue', ta: 'வரிசையில் சேரவும்' },
  available_time: { en: 'Available Time', ta: 'கிடைக்கும் நேரம்' },
  estimated_duration: { en: 'Estimated Duration', ta: 'மதிப்பிடப்பட்ட நேரம்' },
  convenience_fee: { en: 'Convenience Fee', ta: 'வசதிக் கட்டணம்' },
  convenience_fee_free: { en: 'Convenience fee: FREE', ta: 'வசதிக் கட்டணம்: இலவசம்' },
  convenience_fee_waived: { en: 'Convenience fee: Waived', ta: 'வசதிக் கட்டணம்: தள்ளுபடி' },
  convenience_fee_loading: {
    en: 'Checking convenience fee...',
    ta: 'வசதிக் கட்டணம் சரிபார்க்கப்படுகிறது...'
  },
  convenience_fee_note: {
    en: 'Sorry for the extra charge! This small fee helps us maintain and improve Trimmly. Thank you for supporting us. ❤️',
    ta: 'கூடுதல் கட்டணத்திற்கு மன்னிக்கவும்! இந்தச் சிறிய கட்டணம் Trimmly செயலியைப் பராமரிக்கவும் மேம்படுத்தவும் உதவுகிறது. உங்கள் ஆதரவுக்கு நன்றி. ❤️'
  },
  total_amount: { en: 'Total Amount', ta: 'மொத்தத் தொகை' },
  any_qualified_stylist: { en: 'Any Qualified Stylist', ta: 'தகுதியான எந்த சேவையாளரும்' },
  male_stylist: { en: 'Male Stylist', ta: 'ஆண் சேவையாளர்' },
  female_stylist: { en: 'Female Stylist', ta: 'பெண் சேவையாளர்' },
  services: { en: 'Services', ta: 'சேவைகள்' },
  stylists: { en: 'Stylists', ta: 'சேவையாளர்கள்' },
  queue: { en: 'Queue', ta: 'வரிசை' },
  reviews: { en: 'Reviews', ta: 'மதிப்புரைகள்' },
  salon_info: { en: 'Salon Info', ta: 'சலூன் விவரம்' },
  facilities: { en: 'Facilities', ta: 'வசதிகள்' },
  search_salons_placeholder: {
    en: 'Search salons, services or stylists...',
    ta: 'சலூன், சேவை அல்லது சேவையாளரைத் தேடுங்கள்...'
  },
  complete_salon_profile: {
    en: 'Complete your salon profile',
    ta: 'உங்கள் சலூன் விவரத்தை பூர்த்தி செய்யவும்'
  },
  select_salon_type: {
    en: 'Select Your Salon Type',
    ta: 'உங்கள் சலூன் வகையைத் தேர்வு செய்யவும்'
  },
  // Validation & Auth Messages (English + Tamil)
  'validation.full_name_required': {
    en: 'Please enter your full name.',
    ta: 'உங்கள் முழுப் பெயரை உள்ளிடவும்.'
  },
  'validation.full_name_invalid': {
    en: 'Please enter a valid name.',
    ta: 'சரியான பெயரை உள்ளிடவும்.'
  },
  'validation.email_required': {
    en: 'Please enter your email address.',
    ta: 'உங்கள் மின்னஞ்சல் முகவரியை உள்ளிடவும்.'
  },
  'validation.email_invalid': {
    en: 'Please enter a valid email address.',
    ta: 'சரியான மின்னஞ்சல் முகவரியை உள்ளிடவும்.'
  },
  'validation.mobile_required': {
    en: 'Please enter your mobile number.',
    ta: 'உங்கள் மொபைல் எண்ணை உள்ளிடவும்.'
  },
  'validation.mobile_invalid': {
    en: 'Please enter a valid 10-digit mobile number.',
    ta: 'சரியான 10 இலக்க மொபைல் எண்ணை உள்ளிடவும்.'
  },
  'validation.password_required': {
    en: 'Please enter your password.',
    ta: 'உங்கள் கடவுச்சொல்லை உள்ளிடவும்.'
  },
  'validation.password_policy': {
    en: 'Password must be between 6 and 72 characters.',
    ta: 'கடவுச்சொல் 6 முதல் 72 எழுத்துகளுக்குள் இருக்க வேண்டும்.'
  },
  'validation.confirm_password_required': {
    en: 'Please confirm your password.',
    ta: 'உங்கள் கடவுச்சொல்லை உறுதிப்படுத்தவும்.'
  },
  'validation.passwords_mismatch': {
    en: 'Passwords do not match.',
    ta: 'கடவுச்சொற்கள் பொருந்தவில்லை.'
  },
  'validation.terms_required': {
    en: 'Please accept the Terms and Conditions to continue.',
    ta: 'தொடர விதிமுறைகள் மற்றும் நிபந்தனைகளை ஏற்கவும்.'
  },
  'validation.salon_type_required': {
    en: "Please select Men's, Women's or Unisex Salon.",
    ta: 'உங்கள் சலூன் வகையைத் தேர்வு செய்யவும்.'
  },
  'validation.salon_name_required': {
    en: 'Please enter your salon name.',
    ta: 'உங்கள் சலூன் பெயரை உள்ளிடவும்.'
  },
  'validation.salon_address_required': {
    en: 'Please enter your salon address.',
    ta: 'உங்கள் சலூன் முகவரியை உள்ளிடவும்.'
  },
  'validation.salon_location_required': {
    en: 'Please select your salon location on the map.',
    ta: 'உங்கள் சலூன் இருப்பிடத்தைத் தேர்வு செய்யவும்.'
  },
  'validation.pin_invalid': {
    en: 'Please enter a valid 6-digit PIN code.',
    ta: 'சரியான 6 இலக்க அஞ்சல் குறியீட்டை உள்ளிடவும்.'
  },
  'validation.hours_invalid': {
    en: 'Please select valid opening and closing hours.',
    ta: 'சரியான திறப்பு மற்றும் மூடும் நேரத்தைத் தேர்வு செய்யவும்.'
  },
  'validation.joining_code_required': {
    en: 'Please enter your joining code.',
    ta: 'உங்கள் இணைப்புக் குறியீட்டை உள்ளிடவும்.'
  },
  'validation.joining_code_invalid': {
    en: 'Invalid or expired joining code.',
    ta: 'தவறான அல்லது காலாவதியான இணைப்புக் குறியீடு.'
  },
  'validation.salon_required': {
    en: 'Please select a salon.',
    ta: 'ஒரு சலூனைத் தேர்வு செய்யவும்.'
  },
  'validation.unable_join_salon': {
    en: 'Unable to join this salon.',
    ta: 'இந்த சலூனில் இணைய முடியவில்லை.'
  },
  'validation.staff_details_required': {
    en: 'Please complete all required staff details.',
    ta: 'தேவையான அனைத்து ஊழியர் விவரங்களையும் நிரப்பவும்.'
  },
  'validation.complete_required': {
    en: 'Please complete all required fields.',
    ta: 'தேவையான அனைத்து விவரங்களையும் நிரப்பவும்.'
  },
  'validation.check_internet': {
    en: 'Please check your internet connection and try again.',
    ta: 'உங்கள் இணைய இணைப்பைச் சரிபார்த்து மீண்டும் முயற்சிக்கவும்.'
  },
  'validation.timeout': {
    en: 'Registration is taking longer than expected. Please check your email or sign-in status before retrying.',
    ta: 'பதிவு எதிர்பார்த்ததை விட அதிக நேரம் எடுக்கிறது. மீண்டும் முயற்சிக்கும் முன் உங்கள் மின்னஞ்சலைச் சரிபார்க்கவும்.'
  },
  'validation.registration_success': {
    en: 'Registration successful.',
    ta: 'பதிவு வெற்றிகரமாக முடிந்தது.'
  },
  'validation.registration_failed': {
    en: 'Registration failed. Please try again.',
    ta: 'பதிவு தோல்வியடைந்தது. மீண்டும் முயற்சிக்கவும்.'
  },
  'brand.name': { en: BRAND.name, ta: BRAND.tamilName },
  'brand.tagline': { en: BRAND.tagline, ta: BRAND.tamilTagline },
  'brand.customer_app': { en: BRAND.customerApp, ta: BRAND.customerAppTamil },
  'brand.owner_app': { en: BRAND.ownerApp, ta: BRAND.ownerAppTamil },
  'brand.staff_app': { en: BRAND.staffApp, ta: BRAND.staffAppTamil },
  'brand.admin_app': { en: BRAND.adminApp, ta: BRAND.adminAppTamil },
  'wallet.title': { en: WALLET_NAME, ta: 'டிரிம்லி பணப்பை' },
  'wallet.available_balance': { en: 'Available Balance', ta: 'இருப்புத் தொகை' },
  'wallet.add_money': { en: 'Add Money', ta: 'பணம் சேர்க்கவும்' },
  'wallet.cash': { en: CASH_NAME, ta: 'டிரிம்லி பணம்' },
  'wallet.credits': { en: CREDITS_NAME, ta: 'டிரிம்லி சலுகைத் தொகை' },
  'wallet.activity': { en: 'Wallet Activity', ta: 'பணப்பை பரிவர்த்தனைகள்' },
  'wallet.payment_history': { en: 'Payment History', ta: 'பணப் பரிவர்த்தனை வரலாறு' },
  'wallet.refund': { en: 'Refund', ta: 'பணத்திருப்பம்' },
  'wallet.gift_card': { en: 'Gift Card', ta: 'பரிசு அட்டை' },
  'wallet.refer_earn': { en: 'Refer and Earn', ta: 'பரிந்துரைத்து வெகுமதி பெறுங்கள்' },
  'wallet.faq': { en: 'Frequently Asked Questions', ta: 'அடிக்கடி கேட்கப்படும் கேள்விகள்' },
  'wallet.insufficient_balance': {
    en: 'Insufficient wallet balance.',
    ta: 'போதுமான இருப்புத் தொகை இல்லை.'
  },
  'favourites.title': { en: 'Favourites', ta: 'பிடித்தவை' },
  'favourites.salons_tab': { en: 'Favourite Salons', ta: 'பிடித்த சலூன்கள்' },
  'favourites.stylists_tab': {
    en: 'Favourite Stylists',
    ta: 'பிடித்த சிகை அலங்கார நிபுணர்கள்'
  },
  'favourites.added': { en: 'Added to favourites', ta: 'பிடித்தவையில் சேர்க்கப்பட்டது' },
  'favourites.removed': {
    en: 'Removed from favourites',
    ta: 'பிடித்தவையிலிருந்து நீக்கப்பட்டது'
  },
  'favourites.search_placeholder': {
    en: 'Search favourites...',
    ta: 'பிடித்தவற்றைத் தேடுங்கள்...'
  },
  'favourites.explore_salons': {
    en: 'Explore Salons',
    ta: 'சலூன்களைக் கண்டறியுங்கள்'
  },
  'favourites.explore_stylists': {
    en: 'Explore Stylists',
    ta: 'சிகை அலங்கார நிபுணர்களைப் பார்க்கவும்'
  },
  'favourites.book_again': { en: 'Book Again', ta: 'மீண்டும் முன்பதிவு செய்' },
  'favourites.no_waiting': { en: 'No waiting', ta: 'காத்திருப்பு இல்லை' },
  'favourites.view_salon': { en: 'View Salon', ta: 'சலூனைப் பார்க்கவும்' },
  'favourites.view_stylist': { en: 'View Stylist', ta: 'நிபுணரைப் பார்க்கவும்' },
  'favourites.queue_paused': {
    en: 'Queue temporarily paused',
    ta: 'வரிசை தற்காலிகமாக நிறுத்தப்பட்டுள்ளது'
  },
  'favourites.empty_salons_title': {
    en: 'No favourite salons yet',
    ta: 'பிடித்த சலூன்கள் இன்னும் இல்லை'
  },
  'favourites.empty_salons_desc': {
    en: 'Save your favourite salons for faster booking and easy access.',
    ta: 'விரைவான முன்பதிவுக்கும் எளிய அணுகலுக்கும் பிடித்த சலூன்களைச் சேமிக்கவும்.'
  },
  'favourites.empty_stylists_title': {
    en: 'No favourite stylists yet',
    ta: 'பிடித்த சிகை அலங்கார நிபுணர்கள் இன்னும் இல்லை'
  },
  'favourites.empty_stylists_desc': {
    en: 'Save a stylist you love and find them easily when booking your next service.',
    ta: 'அடுத்த சேவையை முன்பதிவு செய்யும்போது எளிதாகக் கண்டறிய பிடித்த நிபுணரைச் சேமிக்கவும்.'
  },
  'favourites.empty_filtered': {
    en: 'No favourites match your filters.',
    ta: 'உங்கள் வடிகட்டிகளுக்குப் பொருந்தும் பிடித்தவை இல்லை.'
  },
  'favourites.clear_filters': { en: 'Clear Filters', ta: 'வடிகட்டிகளை அழி' },
  'favourites.undo': { en: 'Undo', ta: 'செயல்தவிர்' },
  'profile_photo.view': {
    en: 'View Profile Photo',
    ta: 'சுயவிவரப் புகைப்படத்தைப் பார்க்கவும்'
  },
  'profile_photo.take': {
    en: 'Take Photo',
    ta: 'புகைப்படம் எடுக்கவும்'
  },
  'profile_photo.choose_gallery': {
    en: 'Choose from Gallery',
    ta: 'கேலரியிலிருந்து தேர்ந்தெடுக்கவும்'
  },
  'profile_photo.remove': {
    en: 'Remove Custom Photo',
    ta: 'தனிப்பயன் புகைப்படத்தை அகற்றவும்'
  },
  'profile_photo.use_google': {
    en: 'Use Google Profile Photo',
    ta: 'Google சுயவிவரப் புகைப்படத்தைப் பயன்படுத்து'
  },
  'profile_photo.device_only_note': {
    en: 'Custom photos are saved on this device only.',
    ta: 'தனிப்பயன் புகைப்படங்கள் இந்த சாதனத்தில் மட்டுமே சேமிக்கப்படும்.'
  },
  'profile_photo.updated': {
    en: 'Profile photo updated successfully.',
    ta: 'சுயவிவரப் புகைப்படம் புதுப்பிக்கப்பட்டது'
  },
  'profile_photo.remove_title': {
    en: 'Remove profile photo?',
    ta: 'சுயவிவரப் புகைப்படத்தை அகற்றவா?'
  },
  'profile_photo.remove_desc': {
    en: 'Your saved profile photo will be removed from this device.',
    ta: 'உங்கள் சேமிக்கப்பட்ட சுயவிவரப் புகைப்படம் இந்த சாதனத்திலிருந்து அகற்றப்படும்.'
  },
  'salon_logo.title': { en: 'Salon Logo', ta: 'சலூன் லோகோ' },
  'salon_logo.helper': {
    en: 'Your logo will be automatically optimized to 10 KB.',
    ta: 'உங்கள் லோகோ தானாகவே 10 KB ஆக சுருக்கப்படும்.'
  },
  'salon_logo.upload': { en: 'Upload Logo', ta: 'லோகோ பதிவேற்று' },
  'salon_logo.replace': { en: 'Replace Logo', ta: 'லோகோவை மாற்று' },
  'salon_logo.remove': { en: 'Remove Logo', ta: 'லோகோவை அகற்று' },
  'salon_logo.submitted': {
    en: 'Logo submitted successfully. Waiting for admin approval.',
    ta: 'லோகோ சமர்ப்பிக்கப்பட்டது. நிர்வாகி ஒப்புதலுக்காகக் காத்திருக்கிறது.'
  },
  'salon_logo.status_none': { en: 'No logo', ta: 'லோகோ இல்லை' },
  'salon_logo.status_pending': { en: 'Pending approval', ta: 'ஒப்புதல் நிலுவையில்' },
  'salon_logo.status_approved': { en: 'Approved', ta: 'அங்கீகரிக்கப்பட்டது' },
  'salon_logo.status_rejected': { en: 'Rejected', ta: 'நிராகரிக்கப்பட்டது' },
  'salon_cover.title': { en: 'Shop Cover Photo', ta: 'கடை முகப்பு புகைப்படம்' },
  'salon_cover.helper': {
    en: 'Upload a clear photo of your salon entrance or interior. Trimmly automatically optimizes it to 50 KB or less.',
    ta: 'உங்கள் சலூன் நுழைவு அல்லது உட்புறத்தின் தெளிவான புகைப்படத்தை பதிவேற்றவும். டிரிம்லி தானாகவே 50 KB அல்லது அதற்கு குறைவாக சுருக்கும்.'
  },
  'salon_cover.upload': { en: 'Upload Shop Photo', ta: 'புகைப்படம் பதிவேற்று' },
  'salon_cover.replace': { en: 'Replace Photo', ta: 'புகைப்படத்தை மாற்று' },
  'salon_cover.remove': { en: 'Remove Photo', ta: 'புகைப்படத்தை அகற்று' },
  'salon_cover.submitted': {
    en: 'Shop cover photo submitted for approval.',
    ta: 'கடை முகப்பு புகைப்படம் ஒப்புதலுக்கு அனுப்பப்பட்டது.'
  },
  'salon_cover.status_none': { en: 'No cover photo', ta: 'முகப்பு புகைப்படம் இல்லை' },
  'salon_cover.status_pending': { en: 'Pending approval', ta: 'ஒப்புதல் நிலுவையில்' },
  'salon_cover.status_approved': { en: 'Approved', ta: 'அங்கீகரிக்கப்பட்டது' },
  'salon_cover.status_rejected': { en: 'Rejected', ta: 'நிராகரிக்கப்பட்டது' },
  'salon_images.title': { en: 'Salon Images', ta: 'சலூன் படங்கள்' },
  'salon_images.preview_customer': { en: 'Preview Customer View', ta: 'வாடிக்கையாளர் பார்வை' },
  'salon_images.approvals_title': { en: 'Salon Image Approvals', ta: 'சலூன் பட ஒப்புதல்கள்' },
  'salon_images.settings_title': { en: 'Storage & Image Settings', ta: 'சேமிப்பகம் & பட அமைப்புகள்' },
  'worker.search_title': { en: 'Search Worker by ID', ta: 'ஐடி மூலம் பணியாளரைத் தேடு' },
  'worker.search_desc': {
    en: 'Find a Trimmly professional and view their experience, ratings and skills before inviting them.',
    ta: 'அழைப்பதற்கு முன் டிரிம்லி நிபுணரின் அனுபவம், மதிப்பீடுகள் மற்றும் திறன்களைப் பார்க்கவும்.'
  },
  'worker.search_placeholder': {
    en: 'Enter Trimmly Worker ID',
    ta: 'டிரிம்லி பணியாளர் ஐடியை உள்ளிடவும்'
  },
  'worker.search_btn': { en: 'Search Worker', ta: 'பணியாளரைத் தேடு' },
  'worker.unavailable': {
    en: 'Worker profile unavailable. Please check the Worker ID.',
    ta: 'பணியாளர் சுயவிவரம் கிடைக்கவில்லை. ஐடியைச் சரிபார்க்கவும்.'
  },
  'worker.already_member': {
    en: 'This worker is already a member of your salon.',
    ta: 'இந்தப் பணியாளர் ஏற்கனவே உங்கள் சலூனில் உள்ளார்.'
  },
  'worker.send_request': { en: 'Send Joining Request', ta: 'இணைப்புக் கோரிக்கை அனுப்பு' },
  'worker.request_sent': {
    en: 'Joining request sent successfully.',
    ta: 'இணைப்புக் கோரிக்கை வெற்றிகரமாக அனுப்பப்பட்டது.'
  },
  'worker.request_access': {
    en: 'Request Full Profile Access',
    ta: 'முழு சுயவிவர அணுகலைக் கோரு'
  },
  'worker.joining_requests': { en: 'Joining Requests', ta: 'இணைப்புக் கோரிக்கைகள்' },
  'worker.privacy_settings': { en: 'Privacy Settings', ta: 'தனியுரிமை அமைப்புகள்' },
  'worker.discoverable_label': {
    en: 'Allow salon owners to find my professional profile using my Worker ID.',
    ta: 'எனது பணியாளர் ஐடி மூலம் சலூன் உரிமையாளர்கள் என் சுயவிவரத்தைக் கண்டறிய அனுமதிக்கவும்.'
  },
  'attendance.location_verified': { en: 'Location Verified', ta: 'இடம் சரிபார்க்கப்பட்டது' },
  'attendance.outside_salon': {
    en: 'You Are Outside Your Salon',
    ta: 'நீங்கள் உங்கள் சலூனுக்கு வெளியே உள்ளீர்கள்'
  },
  'attendance.gps_required': {
    en: 'Location Access Required',
    ta: 'இருப்பிட அணுகல் தேவை'
  },
  'attendance.permission_rationale': {
    en: 'Trimmly uses your location to verify that you are at your assigned salon during working hours. Location verification helps manage attendance and customer assignments.',
    ta: 'வேலை நேரங்களில் நீங்கள் உங்கள் சலூனில் இருக்கிறீர்களா என்பதைச் சரிபார்க்க Trimmly உங்கள் இருப்பிடத்தைப் பயன்படுத்துகிறது.'
  },
  'attendance.missing_shop_gps': {
    en: 'Salon location has not been configured.',
    ta: 'சலூன் இருப்பிடம் இன்னும் அமைக்கப்படவில்லை.'
  },
  'attendance.my_attendance': { en: 'My Attendance', ta: 'எனது வருகை' },
  'attendance.check_in': { en: 'Check In', ta: 'வருகை பதிவு' },
  'attendance.check_out': { en: 'Check Out', ta: 'வெளியேறு' },
  'attendance.scan_qr': { en: 'Scan Salon QR Code', ta: 'சலூன் QR ஸ்கேன்' },
  'attendance.request_approval': {
    en: 'Request Owner Approval',
    ta: 'உரிமையாளர் ஒப்புதல் கோரு'
  },
  'health.title': { en: 'System Health & Diagnostics', ta: 'கணினி ஆரோக்கியம் & கண்டறிதல்' },
  'health.healthy': { en: 'Healthy', ta: 'சீராக உள்ளது' },
  'health.degraded': { en: 'Degraded', ta: 'மெதுவாக உள்ளது' },
  'health.warning': { en: 'Warning', ta: 'எச்சரிக்கை' },
  'health.critical': { en: 'Critical', ta: 'அவசரம்' },
  'health.unknown': { en: 'Unknown', ta: 'தெரியவில்லை' },
  'health.maintenance': { en: 'Maintenance', ta: 'பராமரிப்பு' },
  'health.run_check': { en: 'Run Full Health Check', ta: 'முழு சோதனை இயக்கு' },
  'health.server_unreachable': {
    en: 'Unable to connect to Trimmly servers.',
    ta: 'Trimmly சேவையகங்களுடன் இணைக்க முடியவில்லை.'
  },
  'health.copy_report': { en: 'Copy Diagnostic Report', ta: 'கண்டறிதல் அறிக்கை நகலெடு' },
  'health.insufficient_data': { en: 'Insufficient data', ta: 'போதுமான தரவு இல்லை' }
};

export function translate(key: string, lang: Language = 'en'): string {
  const entry = TRANSLATIONS[key];
  if (!entry) return key;
  return entry[lang] || entry.en;
}

export function formatCurrencyINR(paise: number, decimals = 0): string {
  const rupees = (Number.isFinite(paise) ? paise : 0) / 100;
  return (
    '₹' +
    rupees.toLocaleString('en-IN', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    })
  );
}

export function formatDurationLabel(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} min`;
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

export function formatShopLocalDate(
  iso: string | number = Date.now(),
  timeZone = 'Asia/Kolkata'
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(d);
  return ['year', 'month', 'day'].map(type => parts.find(p => p.type === type)?.value).join('-');
}

export function formatShopLocalDateTime(
  iso: string | number,
  lang: Language = 'en',
  timeZone = 'Asia/Kolkata'
): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return new Intl.DateTimeFormat(lang === 'ta' ? 'ta-IN' : 'en-IN', {
    timeZone,
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(d);
}
