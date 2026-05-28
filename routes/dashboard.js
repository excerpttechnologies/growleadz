const express = require('express');
const router = express.Router();
const Lead = require('../models/Lead');
const SuperLead = require('../models/SuperLead');
const User = require('../models/User');
const { protect, adminOnly } = require('../middleware/auth');

// Admin dashboard
router.get('/admin', protect, adminOnly, async (req, res) => {
  try {
    const totalSuperLeads = await SuperLead.countDocuments();
    const totalMembers = await User.countDocuments({ role: 'followup_member' });
    const totalLeads = await Lead.countDocuments();

    const statusCounts = await Lead.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);

    const statusMap = {};
    statusCounts.forEach(s => { statusMap[s._id] = s.count; });

    // Leads by superlead
    const leadsBySuperLead = await Lead.aggregate([
      { $group: { _id: '$superLead', count: { $sum: 1 } } },
      { $lookup: { from: 'superleads', localField: '_id', foreignField: '_id', as: 'superLead' } },
      { $unwind: '$superLead' },
      { $project: { name: '$superLead.name', count: 1 } },
      { $sort: { count: -1 } }
    ]);

    // Recent leads (last 10)
    const recentLeads = await Lead.find()
      .sort({ createdAt: -1 })
      .limit(10)
      .populate('superLead', 'name')
      .populate('enteredBy', 'name');

    // Upcoming demos (next 7 days)
    const now = new Date();
    const weekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const upcomingDemos = await Lead.find({
      'scheduledDemo.date': { $gte: now, $lte: weekLater },
      status: 'asking_time'
    }).populate('superLead', 'name').populate('enteredBy', 'name').limit(10);

    // Today's leads
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(); todayEnd.setHours(23, 59, 59, 999);
    const todayLeads = await Lead.countDocuments({ createdAt: { $gte: todayStart, $lte: todayEnd } });

    res.json({
      totalSuperLeads, totalMembers, totalLeads, todayLeads,
      statusMap, leadsBySuperLead, recentLeads, upcomingDemos
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Member dashboard
router.get('/member', protect, async (req, res) => {
  try {
    const { superLeadId } = req.query;
    const filter = { enteredBy: req.user._id };
    if (superLeadId) filter.superLead = superLeadId;

    const totalLeads = await Lead.countDocuments(filter);

    const statusCounts = await Lead.aggregate([
      { $match: filter },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]);
    const statusMap = {};
    statusCounts.forEach(s => { statusMap[s._id] = s.count; });

    // Today's leads
    const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(); todayEnd.setHours(23, 59, 59, 999);
    const todayLeads = await Lead.countDocuments({ ...filter, createdAt: { $gte: todayStart, $lte: todayEnd } });

    // Upcoming demos
    const now = new Date();
    const weekLater = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const upcomingDemos = await Lead.find({
      ...filter,
      'scheduledDemo.date': { $gte: now, $lte: weekLater }
    }).populate('superLead', 'name').limit(5);

    // Overdue demos
    const overdueDemos = await Lead.find({
      ...filter,
      'scheduledDemo.date': { $lt: now },
      status: 'asking_time'
    }).populate('superLead', 'name').limit(5);

    // Recent leads
    const recentLeads = await Lead.find(filter)
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('superLead', 'name');

    res.json({
      totalLeads, todayLeads, statusMap,
      upcomingDemos, overdueDemos, recentLeads
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
