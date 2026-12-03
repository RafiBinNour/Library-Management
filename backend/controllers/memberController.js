'use strict';

const Member = require('../models/Member');
const BorrowTransaction = require('../models/BorrowTransaction');
const { AppError } = require('../middleware/errorHandler');
const { toPublicUploadPath, removeUploadedFile } = require('../middleware/upload');
const { generateMemberId, escapeRegex, parsePagination } = require('../utils/helpers');
const { syncOverdueTransactions } = require('../services/transactionService');
const { recordActivity } = require('../services/activityService');

async function listMembers(req, res, next) {
  try {
    await syncOverdueTransactions();
    const { page, limit, skip } = parsePagination(req.query, 15, 100);
    const search = String(req.query.search || '').trim();
    const status = String(req.query.status || 'all').trim();

    const filter = {};
    if (status && status !== 'all') filter.status = status;
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ fullName: rx }, { memberId: rx }, { phone: rx }, { email: rx }];
    }

    const [members, total] = await Promise.all([
      Member.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Member.countDocuments(filter),
    ]);

    const memberIds = members.map((m) => m._id);
    const loanStats = await BorrowTransaction.aggregate([
      { $match: { member: { $in: memberIds } } },
      {
        $group: {
          _id: '$member',
          totalBorrows: { $sum: 1 },
          activeBorrows: {
            $sum: { $cond: [{ $in: ['$status', ['issued', 'overdue']] }, 1, 0] },
          },
          overdueBorrows: {
            $sum: { $cond: [{ $eq: ['$status', 'overdue'] }, 1, 0] },
          },
        },
      },
    ]);

    const statsMap = new Map(loanStats.map((s) => [String(s._id), s]));
    const items = members.map((m) => {
      const st = statsMap.get(String(m._id)) || {
        totalBorrows: 0,
        activeBorrows: 0,
        overdueBorrows: 0,
      };
      return { ...m, ...st };
    });

    res.json({
      success: true,
      data: {
        items,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getMemberById(req, res, next) {
  try {
    await syncOverdueTransactions();
    const member = await Member.findById(req.params.id).lean();
    if (!member) throw new AppError('Member not found.', 404);

    const transactions = await BorrowTransaction.find({ member: member._id })
      .populate('book', 'title isbn coverImage')
      .sort({ createdAt: -1 });

    const currentBorrowed = transactions.filter((t) => t.status === 'issued' || t.status === 'overdue');
    const previousHistory = transactions.filter((t) => t.status === 'returned');
    const overdueCount = currentBorrowed.filter((t) => t.status === 'overdue').length;

    res.json({
      success: true,
      data: {
        member,
        stats: {
          totalBorrowed: transactions.length,
          currentlyBorrowed: currentBorrowed.length,
          overdueCount,
        },
        currentBorrowed,
        previousHistory,
      },
    });
  } catch (err) {
    next(err);
  }
}

async function createMember(req, res, next) {
  try {
    const fullName = String(req.body.fullName || '').trim();
    const phone = String(req.body.phone || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const address = String(req.body.address || '').trim();
    const status = ['active', 'inactive', 'suspended'].includes(req.body.status)
      ? req.body.status
      : 'active';

    if (!fullName) throw new AppError('Member full name is required.', 400);
    if (!phone) throw new AppError('Member phone number is required.', 400);

    if (email) {
      const emailExists = await Member.exists({ email });
      if (emailExists) throw new AppError('A member with this email is already registered.', 409);
    }

    const totalCount = await Member.countDocuments();
    let memberId = generateMemberId(totalCount);
    while (await Member.exists({ memberId })) {
      memberId = generateMemberId(totalCount + Math.floor(Math.random() * 100));
    }

    const profileImage = req.file ? toPublicUploadPath('avatars', req.file.filename) : '';

    const member = await Member.create({
      memberId,
      fullName,
      phone,
      email,
      address,
      status,
      membershipDate: req.body.membershipDate ? new Date(req.body.membershipDate) : new Date(),
      profileImage,
    });

    await recordActivity({
      type: 'member_added',
      title: `Registered member “${member.fullName}”`,
      description: `Member ID: ${member.memberId}`,
      entityType: 'Member',
      entityId: member._id,
      notify: {
        type: 'member',
        title: 'New member registered',
        message: `${member.fullName} (${member.memberId}) joined the library.`,
        link: `/member-details.html?id=${member._id}`,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Member registered successfully.',
      data: member,
    });
  } catch (err) {
    if (req.file) removeUploadedFile(toPublicUploadPath('avatars', req.file.filename));
    next(err);
  }
}

async function updateMember(req, res, next) {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) throw new AppError('Member not found.', 404);

    if (req.body.fullName !== undefined) {
      const name = String(req.body.fullName).trim();
      if (!name) throw new AppError('Member full name cannot be empty.', 400);
      member.fullName = name;
    }
    if (req.body.phone !== undefined) {
      const phone = String(req.body.phone).trim();
      if (!phone) throw new AppError('Phone number cannot be empty.', 400);
      member.phone = phone;
    }
    if (req.body.email !== undefined) {
      const email = String(req.body.email).trim().toLowerCase();
      if (email) {
        const dup = await Member.exists({ email, _id: { $ne: member._id } });
        if (dup) throw new AppError('Another member already uses this email address.', 409);
      }
      member.email = email;
    }
    if (req.body.address !== undefined) member.address = String(req.body.address).trim();

    if (req.body.status && ['active', 'inactive', 'suspended'].includes(req.body.status)) {
      if (req.body.status !== 'active') {
        const activeLoans = await BorrowTransaction.countDocuments({
          member: member._id,
          status: { $in: ['issued', 'overdue'] },
        });
        if (activeLoans > 0) {
          throw new AppError(
            `Cannot mark member as ${req.body.status} while they have ${activeLoans} active loan${activeLoans === 1 ? '' : 's'}.`,
            400
          );
        }
      }
      member.status = req.body.status;
    }

    if (req.file) {
      const oldImg = member.profileImage;
      member.profileImage = toPublicUploadPath('avatars', req.file.filename);
      if (oldImg) removeUploadedFile(oldImg);
    }

    await member.save();

    await recordActivity({
      type: 'member_updated',
      title: `Updated member “${member.fullName}”`,
      description: `Member ID: ${member.memberId} · Status: ${member.status}`,
      entityType: 'Member',
      entityId: member._id,
    });

    res.json({
      success: true,
      message: 'Member updated successfully.',
      data: member,
    });
  } catch (err) {
    if (req.file) removeUploadedFile(toPublicUploadPath('avatars', req.file.filename));
    next(err);
  }
}

async function deleteMember(req, res, next) {
  try {
    const member = await Member.findById(req.params.id);
    if (!member) throw new AppError('Member not found.', 404);

    const activeLoans = await BorrowTransaction.countDocuments({
      member: member._id,
      status: { $in: ['issued', 'overdue'] },
    });
    if (activeLoans > 0) {
      throw new AppError('Cannot delete a member who currently has books on loan.', 400);
    }

    const hasHistory = await BorrowTransaction.exists({ member: member._id });
    if (hasHistory) {
      throw new AppError(
        'This member has borrowing history. Set their membership status to inactive instead of deleting.',
        400
      );
    }

    const oldImg = member.profileImage;
    await member.deleteOne();
    if (oldImg) removeUploadedFile(oldImg);

    await recordActivity({
      type: 'member_deleted',
      title: `Deleted member “${member.fullName}”`,
      description: `Member ID: ${member.memberId}`,
      entityType: 'Member',
      entityId: member._id,
    });

    res.json({
      success: true,
      message: 'Member deleted successfully.',
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  listMembers,
  getMemberById,
  createMember,
  updateMember,
  deleteMember,
};
