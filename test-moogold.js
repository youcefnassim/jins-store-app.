const crypto = require('crypto');

// Identifiants MooGold
const PARTNER_ID = process.env.MOOGOLD_PARTNER_ID || 'ce9e055f2ff9e1177e3a4c6a525f8abd';
const SECRET_KEY = process.env.MOOGOLD_SECRET_KEY || 'wcZBcjn4UP';
const BASE_URL = process.env.MOOGOLD_BASE_URL || 'https://moogold.com/wp-json/v1/api';

/**
 * Génère les headers d'authentification MooGold
 * Documentation: https://doc.moogold.com/
 */
function generateHeaders(path, payload) {
  const timestamp = Math.floor(Date.now() / 1000);
  const payloadString = JSON.stringify(payload);
  const stringToSign = payloadString + timestamp + path;
  const auth = crypto.createHmac('sha256', SECRET_KEY).update(stringToSign).digest('hex');
  const basicAuth = Buffer.from(`${PARTNER_ID}:${SECRET_KEY}`).toString('base64');

  return {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    'User-Agent': 'JinsStore/1.0 (+https://jins-store.vercel.app)',
    'timestamp': String(timestamp),
    'auth': auth,
    'Authorization': `Basic ${basicAuth}`,
  };
}

/**
 * Envoi d'une requête POST avec le payload JSON
 */
async function sendRequest(path, payload) {
  const url = `${BASE_URL}/${path}`;
  const headers = generateHeaders(path, payload);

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

// Exemple 1 : Vérifier le solde
async function testBalance() {
  console.log('--- TEST 1 : Vérification du Solde Wallet ---');
  const payload = {
    path: 'user/balance',
  };
  await sendRequest('user/balance', payload);
}

// Exemple 2 : Créer une commande de test Mobile Legends
async function testCreateOrder() {
  console.log('\n--- TEST 2 : Commande Mobile Legends ---');
  const payload = {
    path: 'order/create_order',
    partnerOrderId: `TEST-${Date.now()}`,
    data: {
      category: 1,
      'product-id': 215570,
      quantity: 1,
      'User ID': '123456789',
      Server: '1234',
    },
  };
  await sendRequest('order/create_order', payload);
}

(async () => {
  await testBalance();
})();
