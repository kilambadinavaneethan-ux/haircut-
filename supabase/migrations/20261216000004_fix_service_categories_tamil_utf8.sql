-- Backward-compatible migration: repair mojibake Tamil names in default service_categories
INSERT INTO public.service_categories (name, name_tamil, description, audience, icon, display_order)
VALUES
  ('Men Haircut & Styling', 'ஆண்கள் முடி வெட்டு & ஸ்டைலிங்', 'Classic, fade, layer, kids cuts & styling', 'men', 'cut-outline', 10),
  ('Beard & Shave', 'தாடி & ஷேவிங்', 'Trimming, shaping, clean & premium shaves', 'men', 'man-outline', 20),
  ('Men Hair Care', 'ஆண்கள் முடி பராமரிப்பு', 'Wash, hair spa, colouring & head massage', 'men', 'water-outline', 30),
  ('Men Skin Care', 'ஆண்கள் சரும பராமரிப்பு', 'Facial, cleanup, face massage & de-tan', 'men', 'sunny-outline', 40),
  ('Groom & Men Packages', 'மணமகன் & ஆண்கள் தொகுப்பு', 'Combo grooming & groom packages', 'men', 'gift-outline', 50),
  ('Women Haircut & Styling', 'பெண்கள் முடி வெட்டு & ஸ்டைலிங்', 'Trimming, layer, step, bob, blow dry & styling', 'women', 'woman-outline', 60),
  ('Women Hair Care', 'பெண்கள் முடி பராமரிப்பு', 'Wash, spa, highlight, smoothing, keratin', 'women', 'sparkles-outline', 70),
  ('Beauty & Threading', 'அழகு & த்ரெடிங்', 'Eyebrow/face threading, facial, de-tan & makeup', 'women', 'flower-outline', 80),
  ('Waxing', 'வாக்சிங்', 'Hand, leg & salon-configured waxing', 'women', 'body-outline', 90),
  ('Nail Care', 'நகம் பராமரிப்பு', 'Manicure, pedicure, nail art & extensions', 'women', 'color-palette-outline', 100),
  ('Bridal & Occasion', 'மணப்பெண் அலங்காரம்', 'Bridal, engagement, reception makeup & saree draping', 'women', 'ribbon-outline', 110),
  ('Common & Unisex Services', 'அனைவருக்குமான சேவைகள்', 'Common hair care, spa & family packages', 'all', 'people-outline', 120)
ON CONFLICT (audience, name) DO UPDATE
SET name_tamil = EXCLUDED.name_tamil,
    updated_at = timezone('utc'::text, now())
WHERE public.service_categories.name_tamil IS NULL
   OR public.service_categories.name_tamil LIKE '%à®%'
   OR public.service_categories.name_tamil LIKE '%Ã%';
