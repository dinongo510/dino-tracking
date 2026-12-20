// Pure logic xác định người nhận & nội dung push từ dữ liệu RLS (DINO-025b + DINO-041)

export const ALLOWED_KINDS = new Set([
  'coach_msg',
  'client_msg',
  'new_plan',
  'session_done',
  'checkin_sent',
  'coach_broadcast',
  'test_push',
  'assessment_submitted',
  'assessment_requested',
  'assessment_confirmed',
  'monthly_report',
]);

export function shortNameVi(fullName?: string | null): string {
  const clean = String(fullName || '').trim();
  if (!clean) return 'Khách';
  const parts = clean.split(/\s+/).filter(Boolean);
  return parts.length <= 2 ? parts.join(' ') : parts.slice(-2).join(' ');
}

export function trimMsg(text?: string | null, max = 60): string {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trimEnd()}…`;
}

export function clientUrlForMessage(contextType?: string | null, contextId?: string | null): string {
  if (contextType === 'session' && contextId) return `/coach/#/client/session/${contextId}`;
  if (contextType === 'checkin') return '/coach/#/client/checkin';
  if (contextType === 'phase') return '/coach/#/client/plan';
  return '/coach/#/client';
}

export function coachUrlForMessage(
  contextType?: string | null,
  contextId?: string | null,
  clientId?: string | null,
): string {
  if (contextType === 'session' && contextId) return `/coach/#/coach/review/${contextId}`;
  if (contextType === 'checkin' && contextId) return `/coach/#/coach/checkin/${contextId}`;
  if (clientId) return `/coach/#/coach/client/${clientId}`;
  return '/coach/#/coach';
}

export function isSafeRefId(refId: unknown): refId is string {
  return typeof refId === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(refId);
}

// deno-lint-ignore no-explicit-any
export type UserClientLike = any;

export interface ResolvedPush {
  ok: true;
  recipientId: string;
  recipientIds?: string[];
  notificationKind?: string;
  notificationRefId?: string | null;
  skipNotification?: boolean;
  payload: { title: string; body: string; url: string; tag: string };
}

export interface ResolveError {
  ok: false;
  status: number;
  error: string;
}

export async function resolveNotification(
  userClient: UserClientLike,
  callerId: string,
  kind: string,
  refId: string,
): Promise<ResolvedPush | ResolveError> {
  if (!ALLOWED_KINDS.has(kind) || !isSafeRefId(refId)) {
    return { ok: false, status: 400, error: 'invalid_payload' };
  }

  const { data: caller, error: callerErr } = await userClient
    .from('profiles')
    .select('id, role, coach_id, full_name')
    .eq('id', callerId)
    .maybeSingle();
  if (callerErr || !caller) {
    return { ok: false, status: 403, error: 'forbidden' };
  }

  if (kind === 'coach_msg') {
    if (caller.role !== 'coach') return { ok: false, status: 403, error: 'forbidden' };
    const { data: msg } = await userClient
      .from('messages')
      .select('id, client_id, context_type, context_id, author_id, body')
      .eq('id', refId)
      .maybeSingle();
    if (!msg || msg.author_id !== callerId || !msg.client_id || msg.client_id === callerId) {
      return { ok: false, status: 403, error: 'forbidden' };
    }
    return {
      ok: true,
      recipientId: msg.client_id,
      notificationRefId: msg.id,
      payload: {
        title: 'Coach Dino nhắn bạn',
        body: trimMsg(msg.body, 60) || 'Bạn có tin nhắn mới.',
        url: clientUrlForMessage(msg.context_type, msg.context_id),
        tag: `coach-msg-${msg.context_id || msg.id}`,
      },
    };
  }

  if (kind === 'client_msg') {
    const { data: msg } = await userClient
      .from('messages')
      .select('id, client_id, context_type, context_id, author_id, body')
      .eq('id', refId)
      .maybeSingle();
    if (!msg || msg.author_id !== callerId || !msg.client_id) {
      return { ok: false, status: 403, error: 'forbidden' };
    }
    const { data: clientProf } = await userClient
      .from('profiles')
      .select('id, full_name, coach_id')
      .eq('id', msg.client_id)
      .maybeSingle();
    if (!clientProf?.coach_id || clientProf.coach_id === callerId) {
      return { ok: false, status: 403, error: 'forbidden' };
    }
    const clientShort = shortNameVi(clientProf.full_name);
    const isDeleteReq = String(msg.body || '').startsWith('[Yêu cầu xóa tài khoản]');
    return {
      ok: true,
      recipientId: clientProf.coach_id,
      notificationKind: isDeleteReq ? 'delete_request' : 'client_msg',
      notificationRefId: msg.id,
      payload: isDeleteReq
        ? {
            title: `Yêu cầu xóa tài khoản`,
            body: `${clientShort} vừa gửi yêu cầu xóa tài khoản và dữ liệu.`,
            url: `/coach/#/coach/client/${msg.client_id}`,
            tag: `delete-req-${msg.id}`,
          }
        : {
            title: `${clientShort} vừa nhắn bạn`,
            body: trimMsg(msg.body, 60) || 'Có tin nhắn mới từ học viên.',
            url: coachUrlForMessage(msg.context_type, msg.context_id, msg.client_id),
            tag: `client-msg-${msg.context_id || msg.id}`,
          },
    };
  }

  if (kind === 'new_plan') {
    if (caller.role !== 'coach') return { ok: false, status: 403, error: 'forbidden' };
    let { data: prog } = await userClient
      .from('programs')
      .select('id, client_id, name, status')
      .eq('id', refId)
      .maybeSingle();
    if (!prog) {
      const { data: ph } = await userClient
        .from('phases')
        .select('id, client_id, name, status')
        .eq('id', refId)
        .maybeSingle();
      if (ph) prog = ph;
    }
    if (!prog || prog.status !== 'published' || !prog.client_id || prog.client_id === callerId) {
      return { ok: false, status: 403, error: 'forbidden' };
    }
    return {
      ok: true,
      recipientId: prog.client_id,
      notificationRefId: prog.id,
      payload: {
        title: 'Giáo án mới từ Coach Dino',
        body: `Lịch tập "${trimMsg(prog.name, 40) || 'mới'}" đã sẵn sàng. Xem ngay!`,
        url: '/coach/#/client/plan',
        tag: `new-plan-${prog.id}`,
      },
    };
  }

  if (kind === 'session_done') {
    const { data: fb } = await userClient
      .from('session_feedback')
      .select('id, client_id, session_id, completed')
      .or(`id.eq.${refId},session_id.eq.${refId}`)
      .maybeSingle();
    if (!fb || !fb.completed || fb.client_id !== callerId) {
      return { ok: false, status: 403, error: 'forbidden' };
    }
    const [{ data: sess }, { data: clientProf }] = await Promise.all([
      userClient.from('sessions').select('id, title').eq('id', fb.session_id).maybeSingle(),
      userClient.from('profiles').select('id, full_name, coach_id').eq('id', fb.client_id).maybeSingle(),
    ]);
    if (!clientProf?.coach_id || clientProf.coach_id === callerId) {
      return { ok: false, status: 403, error: 'forbidden' };
    }
    const clientShort = shortNameVi(clientProf.full_name);
    const sessTitle = trimMsg(sess?.title || 'buổi tập', 45);
    return {
      ok: true,
      recipientId: clientProf.coach_id,
      notificationRefId: fb.session_id,
      payload: {
        title: 'Hoàn thành buổi tập',
        body: `${clientShort} vừa hoàn thành ${sessTitle}`,
        url: `/coach/#/coach/review/${fb.session_id}`,
        tag: `session-done-${fb.session_id}`,
      },
    };
  }

  if (kind === 'coach_broadcast') {
    if (caller.role !== 'coach') return { ok: false, status: 403, error: 'forbidden' };
    const { data: bc } = await userClient
      .from('coach_broadcasts')
      .select('id, coach_id, title, body, recipient_ids')
      .eq('id', refId)
      .maybeSingle();
    if (!bc || bc.coach_id !== callerId || !Array.isArray(bc.recipient_ids) || !bc.recipient_ids.length) {
      return { ok: false, status: 403, error: 'forbidden' };
    }
    return {
      ok: true,
      recipientId: bc.recipient_ids[0],
      recipientIds: bc.recipient_ids,
      skipNotification: true,
      notificationRefId: bc.id,
      payload: {
        title: trimMsg(bc.title, 80) || 'Thông báo từ Coach Dino',
        body: trimMsg(bc.body, 95) || 'Bạn có thông báo mới.',
        url: '/coach/#/client',
        tag: `coach-broadcast-${bc.id}`,
      },
    };
  }

  if (kind === 'assessment_submitted') {
    const { data: sub } = await userClient
      .from('posture_submissions')
      .select('id, client_id')
      .eq('id', refId)
      .maybeSingle();
    if (!sub || sub.client_id !== callerId) return { ok: false, status: 403, error: 'forbidden' };
    const { data: clientProf } = await userClient
      .from('profiles')
      .select('id, full_name, coach_id')
      .eq('id', sub.client_id)
      .maybeSingle();
    if (!clientProf?.coach_id || clientProf.coach_id === callerId) return { ok: false, status: 403, error: 'forbidden' };
    return {
      ok: true,
      recipientId: clientProf.coach_id,
      notificationRefId: sub.id,
      payload: {
        title: 'Đánh giá tư thế chờ xem',
        body: `${shortNameVi(clientProf.full_name)} vừa gửi bài kiểm tra tư thế.`,
        url: `/coach/#/coach/client/${sub.client_id}?tab=assessment`,
        tag: `assess-sub-${sub.id}`,
      },
    };
  }

  if (kind === 'assessment_requested' || kind === 'assessment_confirmed') {
    if (caller.role !== 'coach') return { ok: false, status: 403, error: 'forbidden' };
    const { data: sub } = await userClient
      .from('posture_submissions')
      .select('id, client_id')
      .eq('id', refId)
      .maybeSingle();
    if (!sub || !sub.client_id || sub.client_id === callerId) return { ok: false, status: 403, error: 'forbidden' };
    return {
      ok: true,
      recipientId: sub.client_id,
      notificationRefId: sub.id,
      payload: kind === 'assessment_requested'
        ? {
            title: 'Yêu cầu kiểm tra tư thế',
            body: 'Coach mời bạn quay/chụp 4 bước kiểm tra tư thế (~2 phút).',
            url: '/coach/#/client/assessment',
            tag: `assess-req-${sub.id}`,
          }
        : {
            title: 'Kết quả đánh giá tư thế',
            body: 'Coach đã xác nhận đánh giá và gửi gợi ý bài sửa tư thế cho bạn.',
            url: '/coach/#/client/assessment',
            tag: `assess-ok-${sub.id}`,
          },
    };
  }

  if (kind === 'monthly_report') {
    if (caller.role !== 'coach') return { ok: false, status: 403, error: 'forbidden' };
    const { data: rep } = await userClient
      .from('monthly_reports')
      .select('id, client_id, month_key, status')
      .eq('id', refId)
      .maybeSingle();
    if (!rep || rep.status !== 'sent' || !rep.client_id || rep.client_id === callerId) {
      return { ok: false, status: 403, error: 'forbidden' };
    }
    return {
      ok: true,
      recipientId: rep.client_id,
      notificationRefId: rep.id,
      payload: {
        title: `Báo cáo tháng ${rep.month_key}`,
        body: 'Coach vừa gửi tổng kết tháng & mục tiêu tháng tới cho bạn.',
        url: '/coach/#/client/reports',
        tag: `monthly-rep-${rep.id}`,
      },
    };
  }

  if (kind === 'test_push') {
    return {
      ok: true,
      recipientId: callerId,
      skipNotification: true,
      payload: {
        title: 'DINOMET — Thông báo thử',
        body: 'Thông báo đẩy đang hoạt động ổn định trên thiết bị này.',
        url: caller.role === 'coach' ? '/coach/#/coach' : '/coach/#/client',
        tag: `test-push-${refId}`,
      },
    };
  }

  // kind === 'checkin_sent'
  const { data: ci } = await userClient
    .from('weekly_checkins')
    .select('id, client_id, week_start')
    .eq('id', refId)
    .maybeSingle();
  if (!ci || ci.client_id !== callerId) {
    return { ok: false, status: 403, error: 'forbidden' };
  }
  const { data: clientProf } = await userClient
    .from('profiles')
    .select('id, full_name, coach_id')
    .eq('id', ci.client_id)
    .maybeSingle();
  if (!clientProf?.coach_id || clientProf.coach_id === callerId) {
    return { ok: false, status: 403, error: 'forbidden' };
  }
  const clientShort = shortNameVi(clientProf.full_name);
  return {
    ok: true,
    recipientId: clientProf.coach_id,
    notificationRefId: ci.id,
    payload: {
      title: 'Check-in tuần mới',
      body: `${clientShort} vừa gửi check-in tuần mới`,
      url: `/coach/#/coach/checkin/${ci.id}`,
      tag: `checkin-sent-${ci.id}`,
    },
  };
}
