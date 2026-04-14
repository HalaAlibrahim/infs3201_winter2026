async function sendEmail(to, subject, body) {
    console.log('\n' + '='.repeat(60));
    console.log('📧 EMAIL SENT');
    console.log('='.repeat(60));
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(`Time: ${new Date().toISOString()}`);
    console.log(`\nBody:\n${body}`);
    console.log('='.repeat(60) + '\n');
    return true;
}

async function send2FACode(email, code, expiresInMinutes = 3) {
    const subject = '🔐 Your 2FA Verification Code';
    const body = `Your verification code is: ${code}\n\nThis code will expire in ${expiresInMinutes} minutes.\n\nIf you did not request this, please ignore this email.`;
    return await sendEmail(email, subject, body);
}

async function sendSuspiciousActivityAlert(email, failedAttempts) {
    const subject = '⚠️ Suspicious Activity Detected';
    const body = `We detected ${failedAttempts} failed 2FA attempts on your account.\n\nTime: ${new Date().toISOString()}\n\nIf this wasn't you, please contact support immediately.`;
    return await sendEmail(email, subject, body);
}

async function sendAccountLockedNotification(email) {
    const subject = '🔒 Your Account Has Been Locked';
    const body = `Your account has been locked due to 10 failed 2FA attempts.\n\nPlease contact an administrator to unlock your account.\n\nTime: ${new Date().toISOString()}`;
    return await sendEmail(email, subject, body);
}

module.exports = {
    sendEmail,
    send2FACode,
    sendSuspiciousActivityAlert,
    sendAccountLockedNotification
};