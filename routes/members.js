const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { protect, adminOnly } = require('../middleware/auth');

// Get all members
router.get('/', protect, adminOnly, async (req, res) => {
  try {
    const members = await User.find({ role: 'followup_member' })
      .select('-password')
      .populate('assignedSuperLeads', 'name date location');
    res.json(members);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get single member
router.get('/:id', protect, adminOnly, async (req, res) => {
  try {
    const member = await User.findById(req.params.id).select('-password').populate('assignedSuperLeads', 'name date location');
    if (!member) return res.status(404).json({ message: 'Member not found' });
    res.json(member);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Create member
router.post('/', protect, adminOnly, async (req, res) => {
  try {
    const { name, password, key, assignedSuperLeads } = req.body;
    if (!name || !password || !key) return res.status(400).json({ message: 'Name, password and key are required' });
    const exists = await User.findOne({ name: { $regex: new RegExp(`^${name}$`, 'i') }, role: 'followup_member' });
    if (exists) return res.status(400).json({ message: 'Member with this name already exists' });
    const hashed = await bcrypt.hash(password, 10);
    const member = await User.create({
      name, password: hashed, key, role: 'followup_member',
      assignedSuperLeads: assignedSuperLeads || []
    });
    const populated = await User.findById(member._id).select('-password').populate('assignedSuperLeads', 'name date location');
    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Update member
router.put('/:id', protect, adminOnly, async (req, res) => {
  try {
    const { name, password, key, assignedSuperLeads, isActive } = req.body;
    const updateData = { name, key, assignedSuperLeads, isActive };
    if (password) {
      updateData.password = await bcrypt.hash(password, 10);
    }
    const member = await User.findByIdAndUpdate(req.params.id, updateData, { new: true, runValidators: true })
      .select('-password').populate('assignedSuperLeads', 'name date location');
    if (!member) return res.status(404).json({ message: 'Member not found' });
    res.json(member);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Delete member
router.delete('/:id', protect, adminOnly, async (req, res) => {
  try {
    const member = await User.findByIdAndDelete(req.params.id);
    if (!member) return res.status(404).json({ message: 'Member not found' });
    res.json({ message: 'Member deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
