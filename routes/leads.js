const express = require('express');
const router = express.Router();
const Lead = require('../models/Lead');
const { protect, adminOnly } = require('../middleware/auth');
const upload = require('../middleware/upload');
const XLSX = require('xlsx');
const path = require('path');
const Tesseract = require('tesseract.js');

// Build filter query
const buildQuery = (query, userId = null) => {
  const filter = {};
  if (userId) filter.enteredBy = userId;
  if (query.superLead) filter.superLead = query.superLead;
  if (query.enteredBy) filter.enteredBy = query.enteredBy;
  if (query.status) filter.status = query.status;
  if (query.search) {
    filter.$or = [
      { name: { $regex: query.search, $options: 'i' } },
      { phone: { $regex: query.search, $options: 'i' } },
      { email: { $regex: query.search, $options: 'i' } },
      { businessName: { $regex: query.search, $options: 'i' } }
    ];
  }
  if (query.dateFrom || query.dateTo) {
    filter.createdAt = {};
    if (query.dateFrom) filter.createdAt.$gte = new Date(query.dateFrom);
    if (query.dateTo) {
      const to = new Date(query.dateTo);
      to.setHours(23, 59, 59, 999);
      filter.createdAt.$lte = to;
    }
  }
  return filter;
};

// Get leads
router.get('/', protect, async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const skip = (page - 1) * limit;

    const filter = req.user.role === 'admin'
      ? buildQuery(req.query)
      : buildQuery(req.query, req.user._id);

    // Admin: exclude rejected and not_interested from main listing unless explicitly requested
    if (req.user.role === 'admin' && !req.query.includeAll && !req.query.status) {
      filter.status = { $nin: ['rejected', 'not_interested'] };
    }

    const total = await Lead.countDocuments(filter);
    const leads = await Lead.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('superLead', 'name location date')
      .populate('enteredBy', 'name');

    res.json({ leads, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Get single lead
router.get('/:id', protect, async (req, res) => {
  try {
    const lead = await Lead.findById(req.params.id)
      .populate('superLead', 'name location date')
      .populate('enteredBy', 'name');
    if (!lead) return res.status(404).json({ message: 'Lead not found' });
    res.json(lead);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Create lead
router.post('/', protect, upload.single('visitingCard'), async (req, res) => {
  try {
    const { superLead, name, businessName, email, phone, note, demoAsked } = req.body;
    if (!superLead || !name) return res.status(400).json({ message: 'Super Lead and Name are required' });
    const leadData = {
      superLead, name, businessName, email, phone, note,
      demoAsked: demoAsked === 'true' || demoAsked === true,
      enteredBy: req.user._id
    };
    if (req.file) {
      leadData.visitingCardUrl = `/uploads/${req.file.filename}`;
    }
    const lead = await Lead.create(leadData);
    const populated = await Lead.findById(lead._id)
      .populate('superLead', 'name location date')
      .populate('enteredBy', 'name');
    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Update lead
router.put('/:id', protect, upload.single('visitingCard'), async (req, res) => {
  try {
    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ message: 'Lead not found' });
    if (req.user.role !== 'admin' && lead.enteredBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    const updateData = { ...req.body };
    if (req.file) updateData.visitingCardUrl = `/uploads/${req.file.filename}`;
    if (updateData.demoAsked !== undefined) updateData.demoAsked = updateData.demoAsked === 'true' || updateData.demoAsked === true;
    const updated = await Lead.findByIdAndUpdate(req.params.id, updateData, { new: true, runValidators: true })
      .populate('superLead', 'name location date')
      .populate('enteredBy', 'name');
    res.json(updated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Update status
router.patch('/:id/status', protect, async (req, res) => {
  try {
    const { status, note, scheduledDemo } = req.body;
    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ message: 'Lead not found' });

    lead.status = status;
    if (note) lead.note = note;
    if (scheduledDemo) lead.scheduledDemo = scheduledDemo;

    lead.statusHistory.push({ status, note, changedBy: req.user._id, changedAt: new Date() });
    await lead.save();

    const populated = await Lead.findById(lead._id)
      .populate('superLead', 'name location date')
      .populate('enteredBy', 'name');
    res.json(populated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Delete lead
router.delete('/:id', protect, async (req, res) => {
  try {
    const lead = await Lead.findById(req.params.id);
    if (!lead) return res.status(404).json({ message: 'Lead not found' });
    if (req.user.role !== 'admin' && lead.enteredBy.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Not authorized' });
    }
    await Lead.findByIdAndDelete(req.params.id);
    res.json({ message: 'Lead deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Download Excel template
router.get('/excel/template', protect, (req, res) => {
  try {
    const wb = XLSX.utils.book_new();
    const headers = ['Name', 'Business Name', 'Email', 'Phone Number', 'Note', 'Demo If Asked (yes/no)'];
    const exampleRow = ['John Doe', 'ABC Corp', 'john@example.com', '9876543210', 'Interested in product', 'no'];
    const ws = XLSX.utils.aoa_to_sheet([headers, exampleRow]);

    // Column widths
    ws['!cols'] = headers.map(() => ({ wch: 22 }));

    XLSX.utils.book_append_sheet(wb, ws, 'Leads Template');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    res.setHeader('Content-Disposition', 'attachment; filename=leads_template.xlsx');
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Import Excel
router.post('/excel/import', protect, upload.single('excelFile'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'Excel file required' });
    const { superLead } = req.body;
    if (!superLead) return res.status(400).json({ message: 'Super Lead ID required' });

    const wb = XLSX.readFile(req.file.path);
    const ws = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

    if (rows.length < 2) return res.status(400).json({ message: 'No data rows found in Excel' });

    const leads = [];
    const errors = [];

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row || !row[0]) continue;
      const name = String(row[0] || '').trim();
      if (!name) { errors.push(`Row ${i + 1}: Name is required`); continue; }
      leads.push({
        superLead,
        enteredBy: req.user._id,
        name,
        businessName: String(row[1] || '').trim(),
        email: String(row[2] || '').trim().toLowerCase(),
        phone: String(row[3] || '').trim(),
        note: String(row[4] || '').trim(),
        demoAsked: String(row[5] || '').toLowerCase() === 'yes',
        importedViaExcel: true
      });
    }

    if (leads.length === 0) return res.status(400).json({ message: 'No valid leads found in Excel', errors });

    const inserted = await Lead.insertMany(leads);
    const populated = await Lead.find({ _id: { $in: inserted.map(l => l._id) } })
      .populate('superLead', 'name location date')
      .populate('enteredBy', 'name');

    res.status(201).json({ message: `${inserted.length} leads imported`, leads: populated, errors });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Extract visiting card using OCR
router.post('/extract-card', protect, upload.single('cardImage'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'Card image required' });

    const imagePath = req.file.path;
    const cardUrl = `/uploads/${req.file.filename}`;

    // Run OCR
    const { data: { text } } = await Tesseract.recognize(imagePath, 'eng', {
      logger: () => {}
    });

    // Extract data from OCR text
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);

    // Extract phone (Indian and international formats)
    const phoneRegex = /(\+?[\d\s\-()]{10,15})/g;
    const phones = text.match(phoneRegex) || [];
    const phone = phones.map(p => p.replace(/\s/g, '').trim()).find(p => p.replace(/\D/g, '').length >= 10) || '';

    // Extract email
    const emailRegex = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
    const emails = text.match(emailRegex) || [];
    const email = emails[0] || '';

    // Heuristic: first meaningful non-email, non-phone line is likely the name
    const nameLine = lines.find(l => {
      const cleaned = l.replace(/[^a-zA-Z\s]/g, '').trim();
      return cleaned.length > 2 && cleaned.length < 50 && !l.includes('@') && !/\d{5,}/.test(l);
    }) || '';

    // Business name: second meaningful line or line with common keywords
    const businessKeywords = /pvt|ltd|llc|inc|corp|technologies|solutions|services|group|enterprises|company|co\.|&/i;
    const businessLine = lines.find(l => {
      const cleaned = l.replace(/[^a-zA-Z\s]/g, '').trim();
      return cleaned !== nameLine && (businessKeywords.test(l) || (cleaned.length > 3 && cleaned !== nameLine));
    }) || '';

    res.json({
      extracted: {
        name: nameLine,
        businessName: businessLine !== nameLine ? businessLine : '',
        phone: phone.replace(/[^\d+]/g, ''),
        email
      },
      visitingCardUrl: cardUrl,
      rawText: text
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

// Save extracted card lead
router.post('/save-card-lead', protect, async (req, res) => {
  try {
    const { superLead, name, businessName, email, phone, note, visitingCardUrl } = req.body;
    if (!superLead || !name) return res.status(400).json({ message: 'Super Lead and Name required' });
    const lead = await Lead.create({
      superLead, name, businessName, email, phone, note,
      visitingCardUrl,
      enteredBy: req.user._id,
      extractedFromCard: true
    });
    const populated = await Lead.findById(lead._id)
      .populate('superLead', 'name location date')
      .populate('enteredBy', 'name');
    res.status(201).json(populated);
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

module.exports = router;
