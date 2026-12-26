// Sends the code with Brevo. https://developers.brevo.com/reference/send-transac-email
export const message = (code) => ({
  subject: `${code} is your Kik vs Grip code`,
  textContent: `Your code: ${code}\n\nType it in the game to sign in. It works for 10 minutes.\n\nYou didn't ask for it? Ignore this email: nobody can sign in without the code.\n\nKik vs Grip`,
  htmlContent: `<div style="font-family:Arial,sans-serif;font-size:16px;color:#06070f;max-width:420px"><p>Your Kik vs Grip code:</p><p style="font-size:36px;font-weight:bold;letter-spacing:6px;margin:16px 0">${code}</p><p>Type it in the game to sign in. It works for 10 minutes.</p><p style="color:#3d4a63">You didn't ask for it? Ignore this email: nobody can sign in without the code.</p></div>`,
});

export const brevo = ({ key, from, fetch: send = fetch }) => async (email, code) => {
  const r = await send('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'Kik vs Grip', email: from }, to: [{ email }], ...message(code) }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!r.ok) throw new Error(`Brevo answered ${r.status}`);
};
