import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomInt } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { createClient } from '@supabase/supabase-js';

const EXPECTED_PARTICIPANTS = 19;
const required = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'JWT_SECRET'];
for (const key of required) {
  if (!process.env[key]) throw new Error(`Missing environment variable: ${key}`);
}
if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters.');

const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});
// const app = express();
// app.use(express.json({ limit: '10kb' }));
// app.use(cors({
//   origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',').map(x => x.trim()) : false
// }));

const app = express();

// Trust Render's reverse proxy
app.set('trust proxy', 1);

app.use(express.json({ limit: '10kb' }));
app.use(cors({
  origin: process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map(x => x.trim())
    : false
}));
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });
const revealLimiter = rateLimit({ windowMs: 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });

function auth(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Please log in again.' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired. Please log in again.' });
  }
}

app.get('/api/health', (_req, res) => res.json({ ok: true, expectedParticipants: EXPECTED_PARTICIPANTS }));

app.post('/api/login', loginLimiter, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const passcode = String(req.body?.passcode || '').trim().toUpperCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !/^[0-9A-F]{6}$/.test(passcode)) {
      return res.status(400).json({ error: 'Enter a valid email and 6-character hexadecimal passcode.' });
    }
    const { data: person, error } = await supabase
      .from('participants').select('id,name,email,passcode_hash').eq('email', email).maybeSingle();
    if (error) throw error;
    if (!person || !(await bcrypt.compare(passcode, person.passcode_hash))) {
      return res.status(401).json({ error: 'Email or passcode is incorrect.' });
    }
    const token = jwt.sign({ sub: person.id, name: person.name }, process.env.JWT_SECRET, { expiresIn: '8h' });
    res.json({ token, name: person.name });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not sign in. Please try again.' });
  }
});


app.get('/api/wheel-names', auth, async (_req, res) => {
  try {
    const { data, error } = await supabase.from('participants').select('name');
    if (error) throw error;
    if (data.length !== EXPECTED_PARTICIPANTS) {
      return res.status(503).json({
        error: `The Secret Santa draw must contain exactly ${EXPECTED_PARTICIPANTS} participants. Please ask the organiser to reset and seed the updated roster.`
      });
    }
    const names = data.map(row => row.name);
    if (new Set(names.map(name => String(name).trim().toLowerCase())).size !== EXPECTED_PARTICIPANTS) {
      return res.status(503).json({ error: 'The participant list contains duplicate names. Please contact the organiser.' });
    }
    for (let i = names.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [names[i], names[j]] = [names[j], names[i]];
    }
    res.json({ names });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not load the wheel names.' });
  }
});

app.post('/api/reveal', auth, revealLimiter, async (req, res) => {
  try {
    const { data: person, error } = await supabase
      .from('participants').select('id,name,assigned_to').eq('id', req.user.sub).maybeSingle();
    if (error) throw error;
    if (!person) return res.status(404).json({ error: 'Participant not found.' });
    if (!person.assigned_to) return res.status(409).json({ error: 'The draw has not been configured yet.' });

    const { data: recipient, error: recipientError } = await supabase
      .from('participants').select('name').eq('id', person.assigned_to).single();
    if (recipientError) throw recipientError;
    res.json({ giver: person.name, recipient: recipient.name });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Could not reveal your Secret Santa recipient.' });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Secret Santa API listening on ${port}`));
