const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { Op } = require('sequelize');
const { User, Role, RolePermission, Permission } = require('../../models');
const { generateToken } = require('../../middleware/auth');
const VerificationToken = require('./models/verification-token.model');
const emails = require('../../middleware/sendMail');
const ROLES = require('../../config/constant');
const { ActivityLog } = require('../../models');
const logActivity = require('../../utils/activityLogger');
require('dotenv').config();
const zohoLogin = require('./zoho-login');

exports.startZohoLogin = (req, res) => {
  try {
    return res.set('Cache-Control', 'no-store').json(zohoLogin.start());
  } catch {
    return res.status(503).json({ message: 'Zoho sign-in is not configured.' });
  }
};

exports.zohoLogin = async (req, res) => {
  try {
    const email = await zohoLogin.verifiedEmail(req.body);
    const user = await User.findOne({ where: { email } });
    if (!user || user.email.toLowerCase() !== email) {
      return res.status(403).json({ message: 'No ERP account matches this Zoho email.' });
    }
    return finishLogin(req, res, user);
  } catch {
    return res.status(400).json({ message: 'Could not verify your Zoho sign-in. Please try again.' });
  }
};

exports.login = async (req, res) => {
  try {
    const { password } = req.body;
    // Local fix: ignore spaces around the email (pasted/autofilled values)
    const email = String(req.body.email || '').trim();
    const user = await User.findOne({ where: { email: email.toLowerCase() } });
    if (!user) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(400).json({ message: 'Invalid credentials' });
    }

    return finishLogin(req, res, user);
  } catch (err) {
    res.status(500).json({ message: 'Server Error', error: err.message });
  }
};

function finishLogin(req, res, user) {
  try {
    if (user.status !== 'active') {
      return res.status(403).json({
        message:
          user.status === 'inactive'
            ? 'Your account is waiting for approval by an administrator.'
            : 'Your account has been disabled. Contact an administrator.',
      });
    }

    const accessToken = generateToken(user);

    const refreshToken = jwt.sign(
      {
        userId: user.userId,
        email: user.email,
        roles: user.roles,
        roleId: user.roleId,
      },
      process.env.REFRESH_SECRET,
      { expiresIn: '7d' },
    );

    res.cookie('refreshToken', refreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    logActivity({
      userId: user.userId,

      contextTag: ActivityLog.CONTEXT_TAGS.AUTH,
      subContext: ActivityLog.SUB_CONTEXTS.USER,

      action: 'LOGIN_SUCCESS',

      entityId: user.userId,
      entityName: user.name || user.username,

      description: `User "${user.username}" logged in successfully`,

      metadata: {
        email: user.email,
        role: user.roles,
        status: user.status,
      },

      req,
    }).catch(console.error);
    res.status(200).json({
      message: 'Login successful',
      accessToken,
      user: {
        userId: user.userId,
        email: user.email,
        username: user.username,
        name: user.name,
        mobileNumber: user.mobileNumber,
        roles: user.roles,
        roleId: user.roleId,
        status: user.status,
        isEmailVerified: user.isEmailVerified,
      },
    });
  } catch (err) {
    res.status(500).json({ message: 'Server Error', error: err.message });
  }
}

// Register
exports.register = async (req, res, next) => {
  try {
    const { username, name, email, mobileNumber = null, password } = req.body; // Set default to null
    const normalizedEmail = email.toLowerCase();

    const existingUser = await User.findOne({
      where: { [Op.or]: [{ username }, { email: normalizedEmail }] },
    });
    if (existingUser) {
      return res.status(400).json({ message: 'Username or Email already exists' });
    }

    const roleData = await Role.findOne({
      where: { roleName: ROLES.ROLES.Users },
    });
    if (!roleData) {
      return res.status(400).json({ message: 'USERS role not found' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = await User.create({
      username,
      name,
      email: normalizedEmail,
      mobileNumber, // Will be null if not provided
      password: hashedPassword,
      roles: [roleData.roleName],
      roleId: roleData.roleId,
      status: 'inactive',
      isEmailVerified: false,
    });

    const verificationToken = jwt.sign({ userId: newUser.userId }, process.env.JWT_SECRET, {
      expiresIn: '1d',
    });

    await VerificationToken.create({
      userId: newUser.userId,
      token: verificationToken,
      email: normalizedEmail,
      isVerified: false,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });
    logActivity({
      userId: newUser.userId,

      contextTag: ActivityLog.CONTEXT_TAGS.AUTH,
      subContext: ActivityLog.SUB_CONTEXTS.USER,

      action: 'USER_REGISTERED',

      entityId: newUser.userId,
      entityName: newUser.name || newUser.username,

      description: `New user "${newUser.username}" registered`,

      newValues: {
        userId: newUser.userId,
        username: newUser.username,
        name: newUser.name,
        email: newUser.email,
        mobileNumber: newUser.mobileNumber,
        role: roleData.roleName,
        status: newUser.status,
        isEmailVerified: newUser.isEmailVerified,
      },

      metadata: {
        registrationType: 'SELF_REGISTRATION',
        verificationEmailSent: true,
      },

      req,
    }).catch(console.error);
    // Send verification email
    const emailContent = emails.accountVerificationEmail(req.headers.host, verificationToken);
    // await emails.sendMail(
    //   newUser.email,
    //   emailContent.subject,
    //   emailContent.text,
    //   emailContent.html
    // );

    res.status(201).json({
      message: 'User registered successfully. Verification email sent.',
      user: {
        userId: newUser.userId,
        username: newUser.username,
        name: newUser.name,
        email: newUser.email,
        mobileNumber: newUser.mobileNumber,
        roles: newUser.roles,
        roleId: newUser.roleId,
        status: newUser.status,
        createdAt: newUser.createdAt,
        isEmailVerified: newUser.isEmailVerified,
      },
    });
  } catch (err) {
    next(err);
  }
};

// Verify Account
exports.verifyAccount = async (req, res, next) => {
  try {
    const { token } = req.params;

    const verificationToken = await VerificationToken.findOne({ token });
    if (!verificationToken) {
      return res.status(400).json({ message: 'Invalid or expired token' });
    }

    if (verificationToken.isVerified) {
      return res.status(400).json({ message: 'Account already verified' });
    }

    if (verificationToken.expiresAt < new Date()) {
      await VerificationToken.deleteOne({ token });
      return res.status(400).json({ message: 'Token has expired' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        await VerificationToken.deleteOne({ token });
        return res.status(400).json({ message: 'Token has expired' });
      }
      return res.status(400).json({ message: 'Invalid token' });
    }

    const user = await User.findByPk(decoded.userId);
    if (!user) {
      return res.status(400).json({ message: 'User not found' });
    }

    user.isEmailVerified = true;
    user.status = 'active';
    await user.save();

    verificationToken.isVerified = true;
    await verificationToken.save();
    logActivity({
      userId: user.userId,

      contextTag: ActivityLog.CONTEXT_TAGS.AUTH,
      subContext: ActivityLog.SUB_CONTEXTS.USER,

      action: 'ACCOUNT_VERIFIED',

      entityId: user.userId,
      entityName: user.name || user.username,

      description: `Account verified for user "${user.username}"`,

      oldValues: {
        isEmailVerified: false,
        status: 'inactive',
      },

      newValues: {
        isEmailVerified: true,
        status: 'active',
      },

      metadata: {
        email: user.email,
        verificationTokenId: verificationToken.id || verificationToken._id || null,
      },

      req,
    }).catch(console.error);
    const emailContent = emails.accountVerificationConfirmationEmail(user.name);
    await emails.sendMail(user.email, emailContent.subject, emailContent.text, emailContent.html);

    res.status(200).json({
      message: 'Account verified successfully',
      isVerified: true,
      email: user.email,
    });
  } catch (err) {
    next(err);
  }
};

// Forgot Password
exports.forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email || typeof email !== 'string' || email.trim() === '') {
      return res.status(400).json({ message: 'Valid email is required' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ where: { email: normalizedEmail } });
    if (!user) {
      return res.status(400).json({ message: 'User not found' });
    }

    const resetToken = jwt.sign({ userId: user.userId }, process.env.JWT_SECRET, {
      expiresIn: '15m',
    });

    await VerificationToken.create({
      userId: user.userId,
      token: resetToken,
      email: normalizedEmail,
      isVerified: false,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24h from now
    });

    req.email = {
      to: user.email,
      params: [req.headers.host, resetToken],
    };

    const emailContent = emails.resetEmail(req.headers.host, resetToken);
    await emails
      .sendMail(user.email, emailContent.subject, emailContent.text, emailContent.html)
      .catch(async (mailError) => {
        if (mailError.responseCode === 550 || /No Such User/i.test(mailError.response)) {
          // Optional: mark user as having invalid email
          await User.update(
            { emailVerified: false, hasBounced: true },
            { where: { userId: user.userId } },
          );

          // Or even delete the stale user if you're aggressive
          // await User.destroy({ where: { userId: user.userId } });
        }
        throw mailError; // still fail the request or handle gracefully
      });

    res.status(200).json({ message: 'Password reset link sent', token: resetToken });
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ message: 'Failed to send reset link', error: err.message });
    }
  }
};

// Reset Password
exports.resetPassword = async (req, res, next) => {
  try {
    const { resetToken, newPassword, email } = req.body;
    if (!resetToken || !newPassword || !email) {
      return res.status(400).json({ message: 'Token, email, and new password are required' });
    }

    // Find verification token in database
    const verificationToken = await VerificationToken.findOne({
      where: { token: resetToken, email, isVerified: false },
    });

    if (!verificationToken) {
      return res.status(400).json({ message: 'Invalid or used token' });
    }

    // Check token expiration
    if (verificationToken.expiresAt < new Date()) {
      await verificationToken.destroy();
      return res.status(400).json({ message: 'Token has expired' });
    }

    // Verify JWT token
    let decoded;
    try {
      decoded = jwt.verify(resetToken, process.env.JWT_SECRET);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        await verificationToken.destroy();
        return res.status(400).json({ message: 'Token has expired' });
      }
      throw err;
    }

    // Find user
    const user = await User.findByPk(decoded.userId);
    if (!user || user.email !== email) {
      return res.status(400).json({ message: 'Invalid token or email' });
    }

    // Validate password strength (optional, adjust as needed)
    if (newPassword.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters long' });
    }

    // Hash new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    user.password = hashedPassword;
    await user.save();

    // Mark token as used
    verificationToken.isVerified = true;
    await verificationToken.save();

    // Send confirmation email
    const emailContent = emails.confirmResetPasswordEmail();
    await emails.sendMail(user.email, emailContent.subject, emailContent.text, emailContent.html);

    res.status(200).json({ message: 'Password changed successfully' });
  } catch (err) {
    next(err);
  }
};

// Validate Reset Token
exports.validateResetToken = async (req, res) => {
  const { token } = req.params;
  try {
    if (!token) {
      return res.status(400).json({ message: 'Token is required' });
    }

    const verificationToken = await VerificationToken.findOne({
      where: { token, isVerified: false },
    });

    if (!verificationToken) {
      return res.status(400).json({ message: 'Invalid or used token' });
    }

    if (verificationToken.expiresAt < new Date()) {
      await verificationToken.destroy();
      return res.status(400).json({ message: 'Token has expired' });
    }

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        await verificationToken.destroy();
        return res.status(400).json({ message: 'Token has expired' });
      }
      return res.status(400).json({ message: `Invalid token: ${err.message}` });
    }

    const user = await User.findByPk(decoded.userId);
    if (!user || user.email !== verificationToken.email) {
      return res.status(400).json({ message: 'Invalid token or email' });
    }

    res.json({ email: user.email });
  } catch (error) {
    res.status(500).json({ message: 'Server error during token validation' });
  }
};

exports.logout = async (req, res) => {
  try {
    res.clearCookie('refreshToken', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'Strict',
    });
    return res.status(200).json({ message: 'Logged out successfully' });
  } catch (err) {
    res.status(500).json({ message: 'Server Error', error: err.message });
  }
};

exports.refreshToken = async (req, res) => {
  try {
    const cookieToken = (req.headers.cookie || '')
      .split(';')
      .map((c) => c.trim())
      .find((c) => c.startsWith('refreshToken='))
      ?.slice('refreshToken='.length);
    const refreshToken = req.body?.refreshToken || cookieToken;
    if (!refreshToken || !process.env.REFRESH_SECRET) {
      return res.status(401).json({ message: 'Invalid refresh token' });
    }

    let payload;
    try {
      payload = jwt.verify(refreshToken, process.env.REFRESH_SECRET);
    } catch {
      return res.status(401).json({ message: 'Invalid refresh token' });
    }

    const user = await User.findByPk(payload.userId);
    if (!user || user.status !== 'active') {
      return res.status(401).json({ message: 'Account is not active' });
    }

    return res.status(200).json({ accessToken: generateToken(user) });
  } catch (err) {
    res.status(500).json({ message: 'Server Error', error: err.message });
  }
};

exports.resendVerificationEmail = async (req, res, next) => {
  try {
    const { email } = req.body;

    if (!email || typeof email !== 'string' || email.trim() === '') {
      return res.status(400).json({ message: 'Valid email is required' });
    }

    // Optional: Add stricter email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: 'Invalid email format' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const user = await User.findOne({ where: { email: normalizedEmail } });
    if (!user) {
      return res.status(400).json({ message: 'User not found' });
    }

    // Check isEmailVerified instead of status
    if (user.isEmailVerified) {
      return res.status(400).json({ message: 'Account is already verified' });
    }

    // Delete any existing verification tokens for this user using Mongoose
    await VerificationToken.deleteMany({ userId: user.userId });

    // Generate a new verification token
    const verificationToken = jwt.sign({ userId: user.userId }, process.env.JWT_SECRET, {
      expiresIn: '1d',
    });

    // Save the new verification token
    await VerificationToken.create({
      userId: user.userId,
      token: verificationToken,
      email: normalizedEmail,
      isVerified: false,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24h from now
    });

    // Send the verification email
    const emailContent = emails.accountVerificationEmail(req.headers.host, verificationToken);

    await emails.sendMail(user.email, emailContent.subject, emailContent.text, emailContent.html);

    res.status(200).json({ message: 'Verification email sent successfully' });
  } catch (err) {
    next(err);
  }
};

exports.changePassword = async (req, res, next) => {
  try {
    const { password, newPassword } = req.body;

    // Validate input
    if (!password || !newPassword) {
      return res.status(400).json({ message: 'Current password and new password are required' });
    }

    if (password === newPassword) {
      return res.status(400).json({
        message: 'New password must be different from current password',
      });
    }

    // Validate password strength (optional, adjust as needed)
    if (newPassword.length < 8) {
      return res.status(400).json({ message: 'New password must be at least 8 characters long' });
    }

    // Get token from Authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({ message: 'Token has expired' });
      }
      return res.status(401).json({ message: 'Invalid token' });
    }

    // Find user
    const user = await User.findByPk(decoded.userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Verify current password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(400).json({ message: 'Current password is incorrect' });
    }

    // Check if account is active
    if (user.status !== 'active') {
      return res.status(403).json({ message: 'Account is inactive or restricted' });
    }

    // Hash new password
    const hashedNewPassword = await bcrypt.hash(newPassword, 10);

    // Update user's password
    user.password = hashedNewPassword;
    await user.save();

    // Activity Log
    logActivity({
      userId: user.userId,

      contextTag: ActivityLog.CONTEXT_TAGS.AUTH,
      subContext: ActivityLog.SUB_CONTEXTS.USER,

      action: 'PASSWORD_CHANGED',

      entityId: user.userId,
      entityName: user.name || user.username,

      description: `Password changed successfully for user "${user.username}"`,

      metadata: {
        email: user.email,
        changedBy: user.userId,
      },

      req,
    }).catch(console.error);

    res.status(200).json({
      message: 'Password changed successfully',
    });
  } catch (err) {
    next(err);
  }
};

/**
 * Get all permissions assigned to the logged-in user's role
 * Assumes: req.user is populated by authentication middleware
 *          req.user.roleId exists
 */
exports.getAllPermissionsOfLoggedInUser = async (req, res) => {
  try {
    const { roleId, name, email } = req.user;

    if (!roleId) {
      return res.status(403).json({ message: 'User role not found' });
    }

    const role = await Role.findByPk(roleId, {
      attributes: ['roleId', 'roleName'],
      include: [
        {
          model: RolePermission,
          as: 'rolepermissions',
          attributes: ['permissionId'],
          include: [
            {
              model: Permission,
              as: 'permission', // ← matches belongsTo in RolePermission
              attributes: ['permissionId', 'name', 'api', 'route', 'module'],
            },
          ],
        },
      ],
    });

    if (!role) {
      return res.status(404).json({ message: 'Role not found' });
    }

    // Safety: check if rolepermissions exists and has data
    const permissions = (role.rolepermissions || [])
      .map((rp) => {
        return {
          permissionId: rp.permission.permissionId,
          name: rp.permission.name,
          action: rp.permission.api,
          route: rp.permission.route,
          module: rp.permission.module,
        };
      })
      .filter(Boolean); // remove nulls

    return res.status(200).json({
      permissions,
      role: role.roleName,
      roleId: role.roleId,
    });
  } catch (err) {
    return res.status(500).json({
      message: 'Failed to fetch permissions',
      error: err.message,
    });
  }
};
/**
 * Validate JWT access token
 * GET /auth/validate-token
 *
 * Header:  Authorization: Bearer <access-token>
 *
 * → 200 OK   – token is valid
 * → 401      – token missing / invalid / expired
 */
exports.validateToken = async (req, res) => {
  try {
    // 1. Get token from Authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'No token provided' });
    }

    const token = authHeader.split(' ')[1];

    // 2. Verify JWT (signature + exp)
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (err) {
      if (err.name === 'TokenExpiredError') {
        return res.status(401).json({ message: 'Token has expired' });
      }
      return res.status(401).json({ message: 'Invalid token' });
    }

    // 3. (Optional) Confirm user still exists & is active
    const user = await User.findByPk(decoded.userId);
    if (!user) {
      return res.status(401).json({ message: 'User not found' });
    }
    if (user.status !== 'active') {
      return res.status(401).json({ message: 'Account is inactive' });
    }

    // 4. Token is valid → just return 200
    return res.status(200).json({ message: 'Token is valid' });
  } catch (err) {
    return res.status(500).json({ message: 'Server error' });
  }
};

exports.deactivateAccount = async (req, res, next) => {
  try {
    // Get user from token (set by auth middleware)
    const { userId } = req.user; // ← assuming auth middleware sets req.user

    if (!userId) {
      return res.status(401).json({ message: 'Authentication required' });
    }

    const user = await User.findByPk(userId);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (user.status === 'inactive') {
      return res.status(400).json({ message: 'Account is already deactivated' });
    }

    // Optional: Prevent deactivation for super admin
    if (user.roles.includes(ROLES.SuperAdmin)) {
      return res.status(403).json({ message: 'SuperAdmin account cannot be deactivated' });
    }

    // Soft deactivate
    const oldStatus = user.status;
    user.status = 'inactive';
    await user.save();
    // Activity Log
    logActivity({
      userId: user.userId,

      contextTag: ActivityLog.CONTEXT_TAGS.AUTH,
      subContext: ActivityLog.SUB_CONTEXTS.USER,

      action: 'ACCOUNT_DEACTIVATED',

      entityId: user.userId,
      entityName: user.name || user.username,

      description: `Account deactivated by user "${user.username}"`,

      oldValues: {
        status: oldStatus,
      },

      newValues: {
        status: 'inactive',
      },

      metadata: {
        email: user.email,
        deactivatedBy: user.userId,
        selfDeactivated: true,
      },

      req,
    }).catch(console.error);

    res.status(200).json({
      message: 'Account deactivated successfully. You can reactivate by logging in again.',
    });
  } catch (err) {
    next(err);
  }
};
