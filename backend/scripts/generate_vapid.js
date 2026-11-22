#!/usr/bin/env node
/**
 * Make the VAPID key pair Web Push needs (services/push.js). Paste the output into backend/.env
 * on the live checkout, set VAPID_SUBJECT to a mailto: address or https: URL of your choice
 * (push services may use it to contact the sender), then restart the dashboard.
 * Generate once: new keys invalidate every phone's subscription.
 */

import webpush from 'web-push';

const { publicKey, privateKey } = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log('VAPID_SUBJECT=mailto:you@example.com');
