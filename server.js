/* eslint-disable @typescript-eslint/no-require-imports */
// Custom server entry point for Octenium cPanel (Phusion Passenger) / Node.js Hosting
const fs = require('fs');
const path = require('path');
const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');

if (!process.env.NODE_ENV) {
  process.env.NODE_ENV = 'production';
}

const hasSrcDir = fs.existsSync(path.join(__dirname, 'src'));
const dev = process.env.NODE_ENV === 'development' && hasSrcDir;
const hostname = process.env.HOSTNAME || '0.0.0.0';
const rawPort = process.env.PORT;
const numericPort = rawPort && /^\d+$/.test(String(rawPort).trim())
  ? parseInt(String(rawPort).trim(), 10)
  : 3000;
const listenTarget = rawPort && String(rawPort).trim() ? rawPort : numericPort;

const app = next({ dev, hostname, port: numericPort });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    createServer(async (req, res) => {
      try {
        const parsedUrl = parse(req.url, true);
        await handle(req, res, parsedUrl);
      } catch (err) {
        console.error('Error occurred handling', req.url, err);
        res.statusCode = 500;
        res.end('Internal Server Error');
      }
    })
      .once('error', (err) => {
        console.error('Server error:', err);
        process.exit(1);
      })
      .listen(listenTarget, () => {
        console.log(
          `> Jin's Store server ready on ${listenTarget} (env: ${process.env.NODE_ENV})`
        );
      });
  })
  .catch((err) => {
    console.error('Error preparing Next.js app:', err);
    process.exit(1);
  });
