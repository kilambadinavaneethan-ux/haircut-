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
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type'
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' }
  });
}

function resolveImageType(raw: unknown): ImageType {
  return String(raw || '').toLowerCase() === 'cover' ? 'cover' : 'logo';
}

function decodeBase64(b64: string): Uint8Array {
  const clean = b64.includes(',') ? b64.split(',')[1] : b64;
  const bin = atob(clean);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function inspectImageHeader(
  bytes: Uint8Array
): {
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
    bytes.length >= 24
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return {
      mimeType: 'image/png',
      ext: 'png',
      width: view.getUint32(16, false),
      height: view.getUint32(20, false)
    };
  }

  // WebP: RIFF....WEBP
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
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (chunk === 'VP8X') {
      const w = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16));
      const h = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16));
      return { mimeType: 'image/webp', ext: 'webp', width: w, height: h };
    }
    if (chunk === 'VP8L' && bytes.length >= 25) {
      const b0 = bytes[21],
        b1 = bytes[22],
        b2 = bytes[23],
        b3 = bytes[24];
      const bits = b0 | (b1 << 8) | (b2 << 16) | (b3 << 24);
      const w = (bits & 0x3fff) + 1;
      const h = ((bits >> 14) & 0x3fff) + 1;
      return { mimeType: 'image/webp', ext: 'webp', width: w, height: h };
    }
    if (chunk === 'VP8 ' && bytes.length >= 30) {
      const w = view.getUint16(26, true) & 0x3fff;
      const h = view.getUint16(28, true) & 0x3fff;
      return { mimeType: 'image/webp', ext: 'webp', width: w, height: h };
    }
    return { mimeType: 'image/webp', ext: 'webp', width: 256, height: 256 };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    let i = 2;
    while (i + 9 < bytes.length) {
      if (bytes[i] !== 0xff) break;
      const marker = bytes[i + 1];
      const len = (bytes[i + 2] << 8) | bytes[i + 3];
      if (marker === 0xc0 || marker === 0xc2) {
        const h = (bytes[i + 5] << 8) | bytes[i + 6];
        const w = (bytes[i + 7] << 8) | bytes[i + 8];
        return { mimeType: 'image/jpeg', ext: 'jpg', width: w, height: h };
      }
      if (len < 2) break;
      i += 2 + len;
    }
    return { mimeType: 'image/jpeg', ext: 'jpg', width: 256, height: 256 };
  }

  return null;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const authHeader = req.headers.get('Authorization') || '';

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } }
    });
    const serviceClient = createClient(supabaseUrl, serviceKey);

    const { data: userData } = await userClient.auth.getUser();
    const user = userData?.user;
    if (!user) {
      return json({ error: 'Authentication required.' }, 401);
    }

    const body = await req.json();
    const action = String(body?.action || '');
    const imageType = resolveImageType(body?.image_type);
    const cfg = IMAGE_LIMITS[imageType];

    if (action === 'upload_pending') {
      const shopId = String(body?.shop_id || '').trim();
      const base64 = String(body?.base64 || '');
      if (!shopId || !base64) {
        return json({ error: 'shop_id and base64 payload are required.' }, 400);
      }

      const bytes = decodeBase64(base64);
      if (bytes.length === 0 || bytes.length > cfg.maxBytes) {
        return json(
          { error: `Image exceeds maximum allowed size of ${cfg.maxBytes} bytes.` },
          400
        );
      }

      const info = inspectImageHeader(bytes);
      if (!info) {
        return json(
          { error: 'Unsupported or corrupted image format. Only WebP, JPEG, or PNG are allowed.' },
          400
        );
      }
      if (
        info.width <= 0 ||
        info.height <= 0 ||
        info.width > cfg.maxWidth ||
        info.height > cfg.maxHeight
      ) {
        return json(
          {
            error: `Image dimensions (${info.width}x${info.height}) exceed ${cfg.maxWidth}x${cfg.maxHeight}.`
          },
          400
        );
      }

      // Check ownership before writing to storage
      const { data: shopRow } = await serviceClient
        .from('shops')
        .select('id, owner_id')
        .eq('id', shopId)
        .maybeSingle();
      if (!shopRow) return json({ error: 'Salon not found.' }, 404);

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
          return json({ error: 'Only the salon owner can upload images for this salon.' }, 403);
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
        return json({ error: uploadErr.message }, 400);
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
        return json({ error: rpcErr.message }, 400);
      }

      const oldPending = (rpcRes as { old_pending_path?: string | null } | null)?.old_pending_path;
      if (oldPending && oldPending !== storagePath) {
        await serviceClient.storage.from(cfg.bucket).remove([oldPending]);
      }

      return json({
        success: true,
        image_type: imageType,
        pending_path: storagePath,
        pending_logo_path: imageType === 'logo' ? storagePath : undefined,
        pending_cover_photo_path: imageType === 'cover' ? storagePath : undefined,
        size_bytes: bytes.length,
        width: info.width,
        height: info.height
      });
    }

    if (action === 'get_approved_url') {
      const shopId = String(body?.shop_id || '');
      const { data: shop } = await serviceClient
        .from('shops')
        .select(`${cfg.pathCol}, ${cfg.statusCol}`)
        .eq('id', shopId)
        .maybeSingle();

      const typed = shop as Record<string, string | null> | null;
      const activePath = typed?.[cfg.pathCol] ?? null;
      const status = typed?.[cfg.statusCol] ?? 'none';

      if (!activePath || status === 'rejected' || status === 'none') {
        return json({ url: null });
      }
      const { data: signed } = await serviceClient.storage
        .from(cfg.bucket)
        .createSignedUrl(activePath, 3600);
      return json({ url: signed?.signedUrl ?? null });
    }

    if (action === 'admin_preview_url') {
      const { data: callerProfile } = await serviceClient
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      if (callerProfile?.role !== 'admin') {
        return json({ error: 'Administrator access required.' }, 403);
      }

      const path = String(body?.path || '');
      if (!path) return json({ url: null });
      const { data: signed } = await serviceClient.storage
        .from(cfg.bucket)
        .createSignedUrl(path, 900);
      return json({ url: signed?.signedUrl ?? null });
    }

    if (action === 'owner_preview_url') {
      const shopId = String(body?.shop_id || '').trim();
      const path = String(body?.path || '').trim();
      if (!shopId || !path || !path.startsWith(`${shopId}/`)) {
        return json({ error: 'Invalid preview request.' }, 400);
      }
      const { data: shop } = await serviceClient
        .from('shops')
        .select('owner_id')
        .eq('id', shopId)
        .maybeSingle();
      if (!shop || shop.owner_id !== user.id) {
        return json({ error: 'Unauthorized.' }, 403);
      }
      const { data: signed } = await serviceClient.storage
        .from(cfg.bucket)
        .createSignedUrl(path, 900);
      return json({ url: signed?.signedUrl ?? null });
    }

    if (action === 'moderate') {
      const shopId = String(body?.shop_id || '');
      const decision = String(body?.decision || '');
      const reason = body?.reason ? String(body.reason) : null;

      let approvedUrl: string | null = null;
      if (decision === 'approve') {
        const { data: shop } = await serviceClient
          .from('shops')
          .select(cfg.pendingCol)
          .eq('id', shopId)
          .maybeSingle();
        const pendingPath = (shop as Record<string, string | null> | null)?.[cfg.pendingCol] ?? null;
        if (pendingPath) {
          const { data: signed } = await serviceClient.storage
            .from(cfg.bucket)
            .createSignedUrl(pendingPath, 60 * 60 * 24 * 365);
          approvedUrl = signed?.signedUrl ?? null;
        }
      }

      const { data: rpcRes, error: rpcErr } = await userClient.rpc(cfg.moderateRpc, {
        p_shop_id: shopId,
        p_decision: decision,
        p_reason: reason,
        p_approved_public_or_signed_url: approvedUrl
      });

      if (rpcErr) return json({ error: rpcErr.message }, 400);

      const deletePaths = (rpcRes as { delete_paths?: string[] } | null)?.delete_paths;
      if (Array.isArray(deletePaths) && deletePaths.length > 0) {
        await serviceClient.storage.from(cfg.bucket).remove(deletePaths);
      }

      return json({ success: true, image_type: imageType, result: rpcRes, approved_url: approvedUrl });
    }

    if (action === 'remove') {
      const shopId = String(body?.shop_id || '');
      const { data: rpcRes, error: rpcErr } = await userClient.rpc(cfg.removeRpc, {
        p_shop_id: shopId
      });
      if (rpcErr) return json({ error: rpcErr.message }, 400);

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
      return json({ success: true, image_type: imageType });
    }

    if (action === 'get_storage_stats') {
      const { data, error } = await userClient.rpc('admin_get_salon_image_storage_stats');
      if (error) return json({ error: error.message }, 403);
      return json({ success: true, stats: data });
    }

    if (action === 'get_settings') {
      const { data, error } = await userClient
        .from('salon_image_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      if (error) return json({ error: error.message }, 400);
      return json({ success: true, settings: data });
    }

    if (action === 'update_settings') {
      const s = body?.settings ?? {};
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
      if (error) return json({ error: error.message }, 403);
      return json({ success: true, settings: data });
    }

    return json({ error: 'Unsupported action.' }, 400);
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Unexpected server error.' }, 500);
  }
});
