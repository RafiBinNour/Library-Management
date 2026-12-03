'use strict';

const express = require('express');
const memberController = require('../controllers/memberController');
const { requireApiAuth } = require('../middleware/auth');
const { uploadAvatar } = require('../middleware/upload');

const router = express.Router();

router.use(requireApiAuth);

router.get('/', memberController.listMembers);
router.get('/:id', memberController.getMemberById);
router.post('/', uploadAvatar.single('profileImage'), memberController.createMember);
router.put('/:id', uploadAvatar.single('profileImage'), memberController.updateMember);
router.delete('/:id', memberController.deleteMember);

module.exports = router;
