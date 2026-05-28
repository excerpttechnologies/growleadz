const express = require('express');
const router = express.Router();
const SuperLead = require('../models/SuperLead');
const User = require('../models/User');
const { protect, adminOnly } = require('../middleware/auth');

// Get all superleads
router.get('/', protect, async (req, res) => {
  try {
    let superleads;
    if (req.user.role === 'admin') {
      superleads = await SuperLead.find().sort({ createdAt: -1 }).populate('createdBy', 'name');
    } else {
      const user = await User.findById(req.user._id).populate('assignedSuperLeads');
      superleads = user.assignedSuperLeads;
    }
    res.json(superleads);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get single superlead
router.get('/:id', protect, async (req, res) => {
  try {
    const sl = await SuperLead.findById(req.params.id).populate('createdBy', 'name');
    if (!sl) return res.status(404).json({ message: 'Super Lead not found' });
    res.json(sl);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Create superlead (admin only)
router.post('/', protect, adminOnly, async (req, res) => {
  try {
    const { name, date, location, purpose, notes } = req.body;
    if (!name || !date) return res.status(400).json({ message: 'Name and date are required' });
    const sl = await SuperLead.create({ name, date, location, purpose, notes, createdBy: req.user._id });
    res.status(201).json(sl);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Update superlead
router.put('/:id', protect, adminOnly, async (req, res) => {
  try {
    const sl = await SuperLead.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!sl) return res.status(404).json({ message: 'Super Lead not found' });
    res.json(sl);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Delete superlead
router.delete('/:id', protect, adminOnly, async (req, res) => {
  try {
    const sl = await SuperLead.findByIdAndDelete(req.params.id);
    if (!sl) return res.status(404).json({ message: 'Super Lead not found' });
    // Remove from all members' assignments
    await User.updateMany({ assignedSuperLeads: req.params.id }, { $pull: { assignedSuperLeads: req.params.id } });
    res.json({ message: 'Super Lead deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get members assigned to a superlead
router.get('/:id/members', protect, adminOnly, async (req, res) => {
  try {
    const members = await User.find({ assignedSuperLeads: req.params.id, role: 'followup_member' }).select('-password');
    res.json(members);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
