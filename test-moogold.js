/* eslint-disable @typescript-eslint/no-require-imports */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// Charger .env.local si les variables ne sont pas déjà dans process.env
function loadLocalEnv() {
  const envPath = path.join(__dirname, '.env.local');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !process.env[key]) {
      process.env[key] = val;
    }
  }
}

loadLocalEnv();

const PARTNER_ID = process.env.MOOGOLD_PARTNER_ID || '';
const SECRET_KEY = process.env.MOOGOLD_SECRET_KEY || '';
const BASE_URL = process.env.MOOGOLD_BASE_URL || 'https://moogold.com/wp-json/v1/api';

if (!PARTNER_ID || !SECRET_KEY) {
  console.error('❌ MOOGOLD_PARTNER_ID et MOOGOLD_SECRET_KEY doivent être définis dans .env.local ou les variables d’environnement.');
  process.exit(1);
}

/**
 * Génère les headers d'authentification MooGold
 * Documentation: https://doc.moogold.com/
 */
function generateHeaders(apiPath, payload) {
  const timestamp = Math.floor(Date.now() / 1000);
  const payloadString = JSON.stringify(payload);
  const stringToSign = payloadString + timestamp + apiPath;
  const auth = crypto.createHmac('sha256', SECRET_KEY).update(stringToSign).digest('hex');
  const basicAuth = Buffer.from(`${PARTNER_ID}:${SECRET_KEY}`).toString('base64');

  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': 'JinsStore/1.0 (+https://jins-store.vercel.app)',
    timestamp: String(timestamp),
    auth,
    Authorization: `Basic ${basicAuth}`,
  };
}

/**
 * Envoi d'une requête POST avec le payload JSON
 */
async function sendRequest(apiPath, payload) {
  const url = `${BASE_URL}/${apiPath}`;
  const headers = generateHeaders(apiPath, payload);

  console.log(`\n========================================`);
  console.log(`Envoi vers : ${url}`);
  console.log(`Payload JSON :`, JSON.stringify(payload, null, 2));
  console.log(`========================================`);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
    });

    console.log(`Code HTTP : ${response.status} (${response.statusText})`);
    const text = await response.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      data = { raw: text.substring(0, 300) };
    }

    console.log(`Réponse du serveur :`, JSON.stringify(data, null, 2));
    return data;
  } catch (err) {
    console.error(`Erreur réseau :`, err.message);
  }
}

async function testBalance() {
  console.log('--- TEST 1 : Vérification du Solde Wallet ---');
  await sendRequest('user/balance', { path: 'user/balance' });
}

async function testCreateOrder() {
  console.log('\n--- TEST 2 : Commande Mobile Legends (sandbox/test) ---');
  await sendRequest('order/create_order', {
    path: 'order/create_order',
    partnerOrderId: `TEST-${Date.now()}`,
    data: {
      category: 1,
      'product-id': 215570,
      quantity: 1,
      'User ID': '123456789',
      Server: '1234',
    },
  });
}

(async () => {
  await testBalance();
  if (process.argv.includes('--create-order')) {
    await testCreateOrder();
  }
})();
