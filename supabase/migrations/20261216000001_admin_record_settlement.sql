-- Backward-compatible migration: atomic admin settlement recording with duplicate-reference protection
ALTER TABLE public.financial_ledger
  ADD COLUMN IF NOT EXISTS payment_method TEXT CHECK (payment_method IN ('upi', 'bank_transfer', 'cash', 'gateway')),
  ADD COLUMN IF NOT EXISTS reference_number TEXT,
  ADD COLUMN IF NOT EXISTS payment_date DATE,
  ADD COLUMN IF NOT EXISTS notes TEXT CHECK (length(notes) <= 500),
  ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES public.profiles(id),
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS financial_ledger_unique_settlement_ref
  ON public.financial_ledger (shop_id, reference_number)
  WHERE kind = 'settlement' AND reference_number IS NOT NULL;

CREATE OR REPLACE FUNCTION public.admin_record_settlement(
  p_shop_id UUID,
  p_amount_paise INTEGER,
  p_method TEXT,
  p_reference TEXT,
  p_payment_date DATE DEFAULT CURRENT_DATE,
  p_notes TEXT DEFAULT NULL,
  p_allow_adjustment BOOLEAN DEFAULT FALSE
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_balance INTEGER;
  v_clean_ref TEXT := NULLIF(TRIM(p_reference), '');
  v_entry_id UUID;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Settlement amount must be greater than zero';
  END IF;

  IF p_method NOT IN ('upi', 'bank_transfer', 'cash', 'gateway') THEN
    RAISE EXCEPTION 'Unsupported payment method';
  END IF;

  IF v_clean_ref IS NULL THEN
    RAISE EXCEPTION 'Transaction reference is required';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.financial_ledger
    WHERE shop_id = p_shop_id AND kind = 'settlement' AND reference_number = v_clean_ref
  ) THEN
    RAISE EXCEPTION 'Duplicate settlement reference for this salon';
  END IF;

  v_balance := COALESCE((
    SELECT SUM(amount_paise)
    FROM public.financial_ledger
    WHERE shop_id = p_shop_id AND kind IN ('walkin', 'settlement', 'reversal')
  ), 0);

  IF NOT p_allow_adjustment AND p_amount_paise > v_balance THEN
    RAISE EXCEPTION 'Settlement amount (%) exceeds verified outstanding balance (%)', p_amount_paise, v_balance;
  END IF;

  INSERT INTO public.financial_ledger (
    shop_id,
    kind,
    amount_paise,
    payment_method,
    reference_number,
    payment_date,
    notes,
    verified_by,
    verified_at
  ) VALUES (
    p_shop_id,
    'settlement',
    -p_amount_paise,
    p_method,
    v_clean_ref,
    COALESCE(p_payment_date, CURRENT_DATE),
    NULLIF(TRIM(p_notes), ''),
    v_admin_id,
    NOW()
  )
  RETURNING id INTO v_entry_id;

  INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, payload)
  VALUES (
    v_admin_id,
    'ADMIN_SETTLEMENT_RECORDED',
    'financial_ledger',
    v_entry_id::TEXT,
    jsonb_build_object(
      'shop_id', p_shop_id,
      'amount_paise', p_amount_paise,
      'method', p_method,
      'reference', v_clean_ref,
      'payment_date', COALESCE(p_payment_date, CURRENT_DATE)
    )
  );

  RETURN jsonb_build_object(
    'success', TRUE,
    'entry_id', v_entry_id,
    'previous_balance_paise', v_balance,
    'new_balance_paise', v_balance - p_amount_paise
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_record_settlement(UUID, INTEGER, TEXT, TEXT, DATE, TEXT, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_record_settlement(UUID, INTEGER, TEXT, TEXT, DATE, TEXT, BOOLEAN) TO authenticated;
