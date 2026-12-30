import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

type ImageType = 'logo' | 'cover';

const IMAGE_LIMITS: Record<
  ImageType,
  {
    bucket: string;
    maxBytes: number;
    maxWidth: number;
    maxHeight: number;
    pathCol: 'logo_path' | 'cover_photo_path';
    pendingCol: 'pending_logo_path' | 'pending_cover_photo_path';
    statusCol: 'logo_status' | 'cover_photo_status';
    submitRpc: string;
    removeRpc: string;
    moderateRpc: string;
  }
> = {
  logo: {
    bucket: 'salon-logos',
    maxBytes: 10_000,
    maxWidth: 256,
    maxHeight: 256,
    pathCol: 'logo_path',
    pendingCol: 'pending_logo_path',
    statusCol: 'logo_status',
    submitRpc: 'owner_submit_salon_logo',
    removeRpc: 'owner_remove_salon_logo',
    moderateRpc: 'admin_moderate_salon_logo'
  },
  cover: {
    bucket: 'salon-covers',
    maxBytes: 50_000,
    maxWidth: 960,
    maxHeight: 540,
    pathCol: 'cover_photo_path',
    pendingCol: 'pending_cover_photo_path',
    statusCol: 'cover_photo_status',
    submitRpc: 'owner_submit_salon_cover_photo',
    removeRpc: 'owner_remove_salon_cover_photo',
    moderateRpc: 'admin_moderate_salon_cover_photo'
  }
};

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

function makeRequestId(): string {
  try {
    return crypto.randomUUID().slice(0, 8);
  } catch {
    return Math.random().toString(36).slice(2, 10);
  }
}

function json(data: unknown, status = 200, requestId?: string) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      ...(requestId ? { 'x-request-id': requestId } : {})
    }
  });
}

function errorJson(code: string, error: string, status: number, requestId: string) {
  return json({ error, code, request_id: requestId }, status, requestId);
}

function resolveImageType(raw: unknown): ImageType {
  return String(raw || '').toLowerCase() === 'cover' ? 'cover' : 'logo';
}

function decodeBase64(b64: string): Uint8Array | null {
  try {
    const clean = (b64.includes(',') ? b64.split(',')[1] : b64).replace(/\s+/g, '');
    if (!clean) return null;
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function inspectImageHeader(bytes: Uint8Array): {
  mimeType: 'image/webp' | 'image/png' | 'image/jpeg';
  ext: 'webp' | 'png' | 'jpg';
  width: number;
  height: number;
} | null {
  if (bytes.length < 16) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A, IHDR at byte 16..23
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a &&
    bytes.length >= 24
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    if (width <= 0 || height <= 0) return null;
    return { mimeType: 'image/png', ext: 'png', width, height };
  }

  // WebP: RIFF....WEBP (supports VP8X, VP8L, VP8 )
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50 &&
    bytes.length >= 30
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === 'VP8X' && bytes.length >= 30) {
      const width = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const height = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      if (width <= 0 || height <= 0) return null;
      return { mimeType: 'image/webp', ext: 'webp', width, height };
    }
    if (chunk === 'VP8L' && bytes.length >= 25 && bytes[20] === 0x2f) {
      const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      if (width <= 0 || height <= 0) return null;
      return { mimeType: 'image/webp', ext: 'webp', width, height };
    }
    if (chunk === 'VP8 ' && bytes.length >= 30) {
      // Lossy VP8 bitstream frame header starts at byte 20; sync code 0x9D 0x01 0x2A at byte 23..25
      if (bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
        const width = view.getUint16(26, true) & 0x3fff;
        const height = view.getUint16(28, true) & 0x3fff;
        if (width <= 0 || height <= 0) return null;
        return { mimeType: 'image/webp', ext: 'webp', width, height };
      }
    }
    return null;
  }

  // JPEG: FF D8 FF (scans SOF0, SOF1, SOF2 markers for accurate dimensions)
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) {
        i++;
        continue;
      }
      while (i < bytes.length && bytes[i] === 0xff) i++;
      if (i >= bytes.length) break;
      const marker = bytes[i];
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i++;
        continue;
      }
      if (i + 2 >= bytes.length) break;
      const len = (bytes[i + 1] << 8) | bytes[i + 2];
      if (len < 2 || i + 1 + len > bytes.length) break;
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        if (i + 7 >= bytes.length) break;
        const height = (bytes[i + 4] << 8) | bytes[i + 5];
        const width = (bytes[i + 6] << 8) | bytes[i + 7];
        if (width <= 0 || height <= 0) return null;
        return { mimeType: 'image/jpeg', ext: 'jpg', width, height };
      }
      i += 1 + len;
    }
    return null;
  }

  return null;
}

function isBucketMissingError(msg?: string | null): boolean {
  return Boolean(msg && /bucket not found|nosuchbucket/i.test(msg));
}

Deno.serve(async req => {
  const requestId = makeRequestId();
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: { ...corsHeaders, 'x-request-id': requestId } });
  }

  if (req.method !== 'POST') {
    return errorJson('METHOD_NOT_ALLOWED', 'Only POST requests are supported.', 405, requestId);
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return errorJson(
        'SERVER_CONFIG_MISSING',
        'Image upload service configuration is incomplete on the server.',
        500,
        requestId
      );
    }

    const authHeader = req.headers.get('Authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return errorJson('SESSION_EXPIRED', 'Authentication required.', 401, requestId);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const serviceClient = createClient(supabaseUrl, serviceKey);

    const { data: userData, error: userErr } = await userClient.auth.getUser();
    const user = userData?.user;
    if (userErr || !user) {
      return errorJson(
        'SESSION_EXPIRED',
        'Your session has expired. Please sign in again.',
        401,
        requestId
      );
    }

    let body: Record<string, unknown>;
    try {
      const parsed = await req.json();
      if (!parsed || typeof parsed !== 'object') {
        return errorJson('INVALID_REQUEST', 'Request body must be a JSON object.', 400, requestId);
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return errorJson('INVALID_REQUEST', 'Invalid JSON request body.', 400, requestId);
    }

    const action = String(body.action || '');
    const imageType = resolveImageType(body.image_type);
    const cfg = IMAGE_LIMITS[imageType];

    if (action === 'upload_pending') {
      const shopId = String(body.shop_id || '').trim();
      const base64 = typeof body.base64 === 'string' ? body.base64 : '';
      if (!shopId || !base64) {
        return errorJson(
          'INVALID_REQUEST',
          'shop_id and base64 payload are required.',
          400,
          requestId
        );
      }

      const bytes = decodeBase64(base64);
      if (!bytes || bytes.length === 0) {
        return errorJson('INVALID_IMAGE', 'Invalid Base64 image data.', 400, requestId);
      }
      if (bytes.length > cfg.maxBytes) {
        return errorJson(
          'PAYLOAD_TOO_LARGE',
          `${imageType === 'cover' ? 'Shop photo' : 'Salon logo'} exceeds maximum allowed size of ${cfg.maxBytes} bytes.`,
          413,
          requestId
        );
      }

      const info = inspectImageHeader(bytes);
      if (!info) {
        return errorJson(
          'INVALID_IMAGE',
          'Unsupported or corrupted image format. Only valid WebP, JPEG, or PNG images are allowed.',
          400,
          requestId
        );
      }
      if (info.width > cfg.maxWidth || info.height > cfg.maxHeight) {
        return errorJson(
          'INVALID_IMAGE',
          `Image dimensions (${info.width}x${info.height}) exceed ${cfg.maxWidth}x${cfg.maxHeight} pixels.`,
          400,
          requestId
        );
      }

      // Check ownership before writing to storage
      const { data: shopRow, error: shopErr } = await serviceClient
        .from('shops')
        .select('id, owner_id')
        .eq('id', shopId)
        .maybeSingle();
      if (shopErr) {
        return errorJson('SERVER_ERROR', 'Unable to verify salon ownership.', 500, requestId);
      }
      if (!shopRow) {
        return errorJson('NOT_FOUND', 'Salon not found.', 404, requestId);
      }

      if (shopRow.owner_id !== user.id) {
        const { data: callerProfile } = await serviceClient
          .from('profiles')
          .select('role, admin_scope')
          .eq('id', user.id)
          .maybeSingle();
        const isImageAdmin =
          callerProfile?.role === 'admin' &&
          (callerProfile.admin_scope === 'super_admin' ||
            callerProfile.admin_scope === 'operations_admin');
        if (!isImageAdmin) {
          return errorJson(
            'FORBIDDEN',
            'You do not have permission to upload images for this salon.',
            403,
            requestId
          );
        }
      }

      const storagePath = `${shopId}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${info.ext}`;
      const { error: uploadErr } = await serviceClient.storage
        .from(cfg.bucket)
        .upload(storagePath, bytes, {
          contentType: info.mimeType,
          upsert: false
        });

      if (uploadErr) {
        if (isBucketMissingError(uploadErr.message)) {
          return errorJson(
            'BUCKET_NOT_FOUND',
            `Storage bucket "${cfg.bucket}" is not configured on the backend.`,
            503,
            requestId
          );
        }
        return errorJson('UPLOAD_FAILED', uploadErr.message, 400, requestId);
      }

      const { data: rpcRes, error: rpcErr } = await userClient.rpc(cfg.submitRpc, {
        p_shop_id: shopId,
        p_pending_path: storagePath,
        p_size_bytes: bytes.length,
        p_width: info.width,
        p_height: info.height
      });

      if (rpcErr) {
        await serviceClient.storage.from(cfg.bucket).remove([storagePath]);
        const msg = rpcErr.message || 'Unable to submit image for approval.';
        const status = /disabled|restricted/i.test(msg) ? 403 : /not found/i.test(msg) ? 404 : 400;
        const code = /disabled|restricted/i.test(msg) ? 'UPLOADS_DISABLED' : 'RPC_ERROR';
        return errorJson(code, msg, status, requestId);
      }

      const oldPending = (rpcRes as { old_pending_path?: string | null } | null)?.old_pending_path;
      if (oldPending && oldPending !== storagePath) {
        await serviceClient.storage.from(cfg.bucket).remove([oldPending]);
      }

      return json(
        {
          success: true,
          image_type: imageType,
          pending_path: storagePath,
          pending_logo_path: imageType === 'logo' ? storagePath : undefined,
          pending_cover_photo_path: imageType === 'cover' ? storagePath : undefined,
          size_bytes: bytes.length,
          width: info.width,
          height: info.height,
          request_id: requestId
        },
        200,
        requestId
      );
    }

    if (action === 'get_approved_url') {
      const shopId = String(body.shop_id || '');
      const { data: shop } = await serviceClient
        .from('shops')
        .select(`${cfg.pathCol}, ${cfg.statusCol}`)
        .eq('id', shopId)
        .maybeSingle();

      const typed = shop as Record<string, string | null> | null;
      const activePath = typed?.[cfg.pathCol] ?? null;
      const status = typed?.[cfg.statusCol] ?? 'none';

      if (!activePath || status === 'rejected' || status === 'none') {
        return json({ url: null }, 200, requestId);
      }
      const { data: signed, error: signErr } = await serviceClient.storage
        .from(cfg.bucket)
        .createSignedUrl(activePath, 3600);
      if (signErr && isBucketMissingError(signErr.message)) {
        return errorJson(
          'BUCKET_NOT_FOUND',
          `Storage bucket "${cfg.bucket}" is missing.`,
          503,
          requestId
        );
      }
      return json({ url: signed?.signedUrl ?? null }, 200, requestId);
    }

    if (action === 'admin_preview_url') {
      const { data: callerProfile } = await serviceClient
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      if (callerProfile?.role !== 'admin') {
        return errorJson('FORBIDDEN', 'Administrator access required.', 403, requestId);
      }

      const path = String(body.path || '');
      if (!path) return json({ url: null }, 200, requestId);
      const { data: signed, error: signErr } = await serviceClient.storage
        .from(cfg.bucket)
        .createSignedUrl(path, 900);
      if (signErr && isBucketMissingError(signErr.message)) {
        return errorJson(
          'BUCKET_NOT_FOUND',
          `Storage bucket "${cfg.bucket}" is missing.`,
          503,
          requestId
        );
      }
      return json({ url: signed?.signedUrl ?? null }, 200, requestId);
    }

    if (action === 'owner_preview_url') {
      const shopId = String(body.shop_id || '').trim();
      const path = String(body.path || '').trim();
      if (!shopId || !path || !path.startsWith(`${shopId}/`)) {
        return errorJson('INVALID_REQUEST', 'Invalid preview request.', 400, requestId);
      }
      const { data: shop } = await serviceClient
        .from('shops')
        .select('owner_id')
        .eq('id', shopId)
        .maybeSingle();
      if (!shop || shop.owner_id !== user.id) {
        return errorJson(
          'FORBIDDEN',
          'You do not have permission to preview this image.',
          403,
          requestId
        );
      }
      const { data: signed, error: signErr } = await serviceClient.storage
        .from(cfg.bucket)
        .createSignedUrl(path, 900);
      if (signErr && isBucketMissingError(signErr.message)) {
        return errorJson(
          'BUCKET_NOT_FOUND',
          `Storage bucket "${cfg.bucket}" is missing.`,
          503,
          requestId
        );
      }
      return json({ url: signed?.signedUrl ?? null }, 200, requestId);
    }

    if (action === 'moderate') {
      const shopId = String(body.shop_id || '');
      const decision = String(body.decision || '');
      const reason = body.reason ? String(body.reason) : null;

      let approvedUrl: string | null = null;
      if (decision === 'approve') {
        const { data: shop } = await serviceClient
          .from('shops')
          .select(cfg.pendingCol)
          .eq('id', shopId)
          .maybeSingle();
        const pendingPath =
          (shop as Record<string, string | null> | null)?.[cfg.pendingCol] ?? null;
        if (pendingPath) {
          const { data: signed, error: signErr } = await serviceClient.storage
            .from(cfg.bucket)
            .createSignedUrl(pendingPath, 60 * 60 * 24 * 365);
          if (signErr && isBucketMissingError(signErr.message)) {
            return errorJson(
              'BUCKET_NOT_FOUND',
              `Storage bucket "${cfg.bucket}" is missing.`,
              503,
              requestId
            );
          }
          approvedUrl = signed?.signedUrl ?? null;
        }
      }

      const { data: rpcRes, error: rpcErr } = await userClient.rpc(cfg.moderateRpc, {
        p_shop_id: shopId,
        p_decision: decision,
        p_reason: reason,
        p_approved_public_or_signed_url: approvedUrl
      });

      if (rpcErr) {
        const status = /only super admin|operations admin|unauthorized/i.test(rpcErr.message || '')
          ? 403
          : 400;
        return errorJson(
          status === 403 ? 'FORBIDDEN' : 'RPC_ERROR',
          rpcErr.message,
          status,
          requestId
        );
      }

      const deletePaths = (rpcRes as { delete_paths?: string[] } | null)?.delete_paths;
      if (Array.isArray(deletePaths) && deletePaths.length > 0) {
        await serviceClient.storage.from(cfg.bucket).remove(deletePaths);
      }

      return json(
        { success: true, image_type: imageType, result: rpcRes, approved_url: approvedUrl },
        200,
        requestId
      );
    }

    if (action === 'remove') {
      const shopId = String(body.shop_id || '');
      const { data: rpcRes, error: rpcErr } = await userClient.rpc(cfg.removeRpc, {
        p_shop_id: shopId
      });
      if (rpcErr) {
        const status = /only the salon owner|unauthorized/i.test(rpcErr.message || '') ? 403 : 400;
        return errorJson(
          status === 403 ? 'FORBIDDEN' : 'RPC_ERROR',
          rpcErr.message,
          status,
          requestId
        );
      }

      const typed = rpcRes as {
        removed_logo_path?: string | null;
        removed_cover_photo_path?: string | null;
        removed_pending_path?: string | null;
      } | null;
      const toDelete = [
        typed?.removed_logo_path,
        typed?.removed_cover_photo_path,
        typed?.removed_pending_path
      ].filter((p): p is string => Boolean(p));
      if (toDelete.length > 0) {
        await serviceClient.storage.from(cfg.bucket).remove(toDelete);
      }
      return json({ success: true, image_type: imageType }, 200, requestId);
    }

    if (action === 'get_storage_stats') {
      const { data, error } = await userClient.rpc('admin_get_salon_image_storage_stats');
      if (error) return errorJson('FORBIDDEN', error.message, 403, requestId);
      return json({ success: true, stats: data }, 200, requestId);
    }

    if (action === 'get_settings') {
      const { data, error } = await userClient
        .from('salon_image_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      if (error) return errorJson('SERVER_ERROR', error.message, 400, requestId);
      return json({ success: true, settings: data }, 200, requestId);
    }

    if (action === 'update_settings') {
      const s = (body.settings ?? {}) as Record<string, unknown>;
      const { data, error } = await userClient.rpc('admin_update_salon_image_settings', {
        p_logo_upload_enabled: s.logo_upload_enabled,
        p_cover_photo_upload_enabled: s.cover_photo_upload_enabled,
        p_require_logo_approval: s.require_logo_approval,
        p_require_cover_photo_approval: s.require_cover_photo_approval,
        p_max_logo_size_bytes: s.max_logo_size_bytes,
        p_max_cover_size_bytes: s.max_cover_size_bytes,
        p_max_original_logo_bytes: s.max_original_logo_bytes,
        p_max_original_cover_bytes: s.max_original_cover_bytes,
        p_upload_cooldown_seconds: s.upload_cooldown_seconds,
        p_auto_cleanup_enabled: s.auto_cleanup_enabled,
        p_allow_replacement: s.allow_replacement
      });
      if (error) return errorJson('FORBIDDEN', error.message, 403, requestId);
      return json({ success: true, settings: data }, 200, requestId);
    }

    return errorJson('UNSUPPORTED_ACTION', `Unsupported action: ${action}`, 400, requestId);
  } catch (err) {
    return errorJson(
      'SERVER_ERROR',
      err instanceof Error ? err.message : 'Unexpected server error.',
      500,
      requestId
    );
  }
});
