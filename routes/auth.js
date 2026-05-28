const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const generateToken = (id) => jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '7d' });

// Admin login
router.post('/admin-login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ message: 'Email and password required' });
    const user = await User.findOne({ email: email.toLowerCase(), role: 'admin' });
    if (!user) return res.status(401).json({ message: 'Invalid credentials' });
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ message: 'Invalid credentials' });
    res.json({
      token: generateToken(user._id),
      user: { _id: user._id, name: user.name, email: user.email, role: user.role }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Member login
router.post('/login', async (req, res) => {
  try {
    const { name, password, key } = req.body;
    if (!name || !password || !key) return res.status(400).json({ message: 'Name, password and key required' });
    const user = await User.findOne({ name: { $regex: new RegExp(`^${name}$`, 'i') }, role: 'followup_member', key });
    if (!user) return res.status(401).json({ message: 'Invalid credentials or key' });
    const match = await bcrypt.compare(password, user.password);
    if (!match) return res.status(401).json({ message: 'Invalid credentials or key' });
    if (!user.isActive) return res.status(401).json({ message: 'Account is deactivated' });
    await user.populate('assignedSuperLeads');
    res.json({
      token: generateToken(user._id),
      user: { _id: user._id, name: user.name, role: user.role, assignedSuperLeads: user.assignedSuperLeads }
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
