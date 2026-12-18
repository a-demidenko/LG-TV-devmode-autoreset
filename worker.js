// Renews the LG webOS TV Developer Mode session on a schedule (Cron Trigger).
// Every env variable whose name starts with TOKEN_TV holds one TV session token.
// HTTP requests only report the configuration; they never call LG.

const RESET_URL = 'https://developer.lge.com/secure/ResetDevModeSession.dev';
const REQUEST_TIMEOUT_MS = 15000;

export default {
  async fetch(request, env) {
    return Response.json(
      { ok: true, configured_tvs: getTvTokens(env).length, reset_performed: false },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  },

  async scheduled(controller, env) {
    const tvTokens = getTvTokens(env);
    if (tvTokens.length === 0) {
      throw new Error('No TOKEN_TV* secrets configured');
    }

    const results = await Promise.all(tvTokens.map(resetDevModeSession));
    console.log(JSON.stringify({ scheduledTime: controller.scheduledTime, results }));

    const failedCount = results.filter(result => !result.success).length;
    if (failedCount > 0) {
      // An uncaught exception marks this Cron run as failed in Workers metrics.
      throw new Error(`Developer Mode renewal failed for ${failedCount} of ${results.length} TVs`);
    }
  },
};

// The name is trimmed only for matching, so a secret saved as " TOKEN_TV5" is still found.
function getTvTokens(env) {
  return Object.keys(env)
    .filter(name => name.trim().startsWith('TOKEN_TV') && typeof env[name] === 'string')
    .map(name => ({ name: name.trim(), token: env[name].trim() }))
    .filter(tvToken => tvToken.token);
}

// LG answers JSON like {"result":"success","errorCode":"200","errorMsg":"..."}.
// Success = HTTP 2xx and result "success". Only fixed categories are logged:
// text coming from LG or from an exception may contain the token.
async function resetDevModeSession({ name, token }) {
  try {
    const resetUrl = `${RESET_URL}?sessionToken=${encodeURIComponent(token)}`;
    const response = await fetch(resetUrl, {
      redirect: 'manual', // never send the token on to another URL
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    let lgAnswer;
    try {
      lgAnswer = await response.json();
    } catch (error) {
      if (error?.name !== 'SyntaxError') throw error; // timeout or broken connection while reading the body
      return { tv: name, status: response.status, success: false, error: 'invalid_json' };
    }
    const success = response.ok && lgAnswer?.result === 'success';
    return {
      tv: name,
      status: response.status,
      success,
      ...(success ? {} : { error: 'lg_rejected', errorCode: toSafeCode(lgAnswer?.errorCode) }),
    };
  } catch (error) {
    return { tv: name, success: false, error: error?.name === 'TimeoutError' ? 'timeout' : 'network' };
  }
}

// LG error codes are short numbers; anything else is dropped rather than logged.
function toSafeCode(value) {
  const code = String(value ?? '');
  return /^\d{1,6}$/.test(code) ? code : null;
}
