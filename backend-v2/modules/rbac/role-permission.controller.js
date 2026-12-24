const { v4: uuidv4 } = require('uuid');
const { Permission, Role, RolePermission } = require('../../models');

const ACCESS_ACTIONS = ['view', 'export', 'edit', 'write', 'delete'];

const setModuleAccess = async (req, res, next) => {
  const { roleId } = req.params;
  const { modules, actions } = req.body;
  if (
    !Array.isArray(modules) ||
    !modules.length ||
    !modules.every((module) => typeof module === 'string' && module.trim()) ||
    !Array.isArray(actions) ||
    !actions.every((action) => ACCESS_ACTIONS.includes(action))
  ) {
    return res.status(400).json({ message: 'Provide valid modules and access actions.' });
  }

  try {
    const result = await Role.sequelize.transaction(async (transaction) => {
      const role = await Role.findByPk(roleId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!role) return { status: 404, message: 'Role not found.' };
      if (role.roleName === 'SUPER_ADMIN') {
        return { status: 400, message: 'Super Admin has automatic full access.' };
      }

      const permissions = await Permission.findAll({
        where: { module: modules, api: ACCESS_ACTIONS },
        order: [['permissionId', 'ASC']],
        transaction,
      });
      const byModule = new Map();
      for (const permission of permissions) {
        if (!byModule.has(permission.module)) byModule.set(permission.module, []);
        byModule.get(permission.module).push(permission);
      }
      if (!modules.every((module) => byModule.has(module))) {
        return { status: 400, message: 'One or more permission modules are unavailable.' };
      }

      const desired = new Set(actions);
      const grants = await RolePermission.findAll({
        where: { roleId, permissionId: permissions.map(({ permissionId }) => permissionId) },
        transaction,
      });
      const granted = new Set(grants.map(({ permissionId }) => permissionId));
      const revoke = permissions
        .filter(({ api, permissionId }) => !desired.has(api) && granted.has(permissionId))
        .map(({ permissionId }) => permissionId);
      if (revoke.length) {
        await RolePermission.destroy({ where: { roleId, permissionId: revoke }, transaction });
      }

      const add = [];
      for (const entries of byModule.values()) {
        for (const action of desired) {
          const candidates = entries.filter(({ api }) => api === action);
          if (
            candidates.length &&
            !candidates.some(({ permissionId }) => granted.has(permissionId))
          ) {
            add.push({ id: uuidv4(), roleId, permissionId: candidates[0].permissionId });
          }
        }
      }
      if (add.length) await RolePermission.bulkCreate(add, { transaction });
      return {
        status: 200, message: 'Access updated.', roleName: role.roleName,
        granted: add.length, revoked: revoke.length,
      };
    });
    if (result.granted || result.revoked) {
      await require('../../utils/activityLogger')({
        req, userId: req.user.userId, contextTag: 'SYSTEM', subContext: 'ROLE',
        action: 'ROLE_ACCESS_UPDATED', entityId: roleId, entityName: result.roleName,
        description: `Updated access for ${modules.join(', ')}. Granted ${result.granted}, revoked ${result.revoked}.`,
        metadata: { modules, actions, granted: result.granted, revoked: result.revoked },
      });
    }
    return res.status(result.status).json({ message: result.message });
  } catch (error) {
    next(error);
  }
};

const assignPermissionToRole = async (req, res) => {
  try {
    const { roleId, permissionId } = req.body;

    if (!roleId || !permissionId) {
      return res.status(400).json({ message: 'roleId and permissionId are required.' });
    }

    const role = await Role.findByPk(roleId);
    if (!role) {
      return res.status(404).json({ message: 'Role not found.' });
    }

    const permission = await Permission.findByPk(permissionId);
    if (!permission) {
      return res.status(404).json({ message: 'Permission not found.' });
    }

    const existingRolePermission = await RolePermission.findOne({
      where: { roleId, permissionId },
    });

    if (existingRolePermission) {
      return res.status(200).json({
        message: 'Permission already assigned to role.',
        rolePermission: {
          id: existingRolePermission.id,
          roleId,
          permissionId,
        },
      });
    }

    const rolePermission = await RolePermission.create({
      id: uuidv4(),
      roleId,
      permissionId,
    });

    res.status(201).json({
      message: 'Permission assigned to role successfully.',
      rolePermission: {
        id: rolePermission.id,
        roleId,
        permissionId,
      },
    });
  } catch (error) {
    res.status(500).json({
      message: 'Error assigning permission to role.',
      error: error.message,
    });
  }
};

const removePermissionFromRole = async (req, res) => {
  try {
    const { roleId, permissionId } = req.body;

    if (!roleId || !permissionId) {
      return res.status(400).json({ message: 'roleId and permissionId are required.' });
    }

    const role = await Role.findByPk(roleId);
    if (!role) {
      return res.status(404).json({ message: 'Role not found.' });
    }

    const permission = await Permission.findByPk(permissionId);
    if (!permission) {
      return res.status(404).json({ message: 'Permission not found.' });
    }

    const rolePermission = await RolePermission.findOne({
      where: { roleId, permissionId },
    });

    if (!rolePermission) {
      return res.status(404).json({
        message: 'Permission not assigned to role.',
      });
    }

    await rolePermission.destroy();

    res.status(200).json({
      message: 'Permission removed from role successfully.',
      rolePermission: { roleId, permissionId },
    });
  } catch (error) {
    res.status(500).json({
      message: 'Error removing permission from role.',
      error: error.message,
    });
  }
};

const getAllRolePermissionsByRoleId = async (req, res) => {
  try {
    const { roleId } = req.params;

    if (!roleId) {
      return res.status(400).json({ message: 'roleId is required.' });
    }

    const role = await Role.findByPk(roleId);
    if (!role) {
      return res.status(404).json({ message: 'Role not found.' });
    }

    const rolePermissions = await RolePermission.findAll({
      where: { roleId },
      include: [
        {
          model: Role,
          as: 'role',
          attributes: ['roleId', 'roleName'],
        },
        {
          model: Permission,
          as: 'permission', // Ensure this matches the model association
          attributes: ['permissionId', 'module', 'name', 'route', 'api'],
        },
      ],
      logging: console.log,
    });

    if (!rolePermissions.length) {
      return res.status(200).json({
        message: 'No permissions found for this role.',
        roleId,
        rolePermissions: [],
      });
    }

    const formattedPermissions = rolePermissions.map((rp) => ({
      id: rp.id,
      roleId: rp.roleId,
      permissionId: rp.permissionId,
      role: {
        roleId: rp.Role?.roleId,
        roleName: rp.Role?.roleName,
      },
      permission: {
        permissionId: rp.permissions?.permissionId,
        module: rp.permissions?.module,
        name: rp.permissions?.name,
        route: rp.permissions?.route,
        api: rp.permissions?.api,
      },
    }));

    res.status(200).json({
      message: 'Role permissions retrieved successfully.',
      roleId,
      rolePermissions: formattedPermissions,
    });
  } catch (error) {
    res.status(500).json({
      message: 'Error retrieving role permissions.',
      error: error.message,
    });
  }
};

const getRolePermissionByRoleIdAndPermissionId = async (req, res) => {
  try {
    const { roleId, permissionId } = req.params;

    if (!roleId || !permissionId) {
      return res.status(400).json({ message: 'roleId and permissionId are required.' });
    }

    const role = await Role.findByPk(roleId);
    if (!role) {
      return res.status(404).json({ message: 'Role not found.' });
    }

    const permission = await Permission.findByPk(permissionId);
    if (!permission) {
      return res.status(404).json({ message: 'Permission not found.' });
    }

    const rolePermission = await RolePermission.findOne({
      where: { roleId, permissionId },
      include: [
        {
          model: Role,
          as: 'role',
          attributes: ['roleId', 'roleName'],
        },
        {
          model: Permission,
          as: 'permission',
          attributes: ['permissionId', 'module', 'name', 'route', 'api'],
        },
      ],
    });

    if (!rolePermission) {
      return res.status(404).json({
        message: 'Permission not assigned to role.',
      });
    }

    res.status(200).json({
      message: 'Role permission retrieved successfully.',
      rolePermission: {
        id: rolePermission.id,
        roleId: rolePermission.roleId,
        permissionId: rolePermission.permissionId,
        role: {
          roleId: rolePermission.Role?.roleId,
          roleName: rolePermission.Role?.roleName,
        },
        permission: {
          permissionId: rolePermission.permissions?.permissionId,
          module: rolePermission.permissions?.module,
          name: rolePermission.permissions?.name,
          route: rolePermission.permissions?.route,
          api: rolePermission.permissions?.api,
        },
      },
    });
  } catch (error) {
    res.status(500).json({
      message: 'Error retrieving role permission.',
      error: error.message,
    });
  }
};

const getAllRolePermissions = async (req, res) => {
  try {
    const rolePermissions = await RolePermission.findAll({
      include: [
        {
          model: Role,
          as: 'role',
          attributes: ['roleId', 'roleName'],
        },
        {
          model: Permission,
          as: 'permission',
          attributes: ['permissionId', 'module', 'name', 'route', 'api'],
        },
      ],
    });

    const formattedPermissions = rolePermissions.map((rp) => ({
      id: rp.id,
      roleId: rp.roleId,
      permissionId: rp.permissionId,
      role: {
        roleId: rp.Role?.roleId,
        roleName: rp.Role?.roleName,
      },
      permission: {
        permissionId: rp.permissions?.permissionId,
        module: rp.permissions?.module,
        name: rp.permissions?.name,
        route: rp.permissions?.route,
        api: rp.permissions?.api,
      },
    }));

    res.status(200).json({
      message: 'All role permissions retrieved successfully.',
      rolePermissions: formattedPermissions,
    });
  } catch (error) {
    res.status(500).json({
      message: 'Error retrieving all role permissions.',
      error: error.message,
    });
  }
};

module.exports = {
  setModuleAccess,
  assignPermissionToRole,
  removePermissionFromRole,
  getAllRolePermissionsByRoleId,
  getRolePermissionByRoleIdAndPermissionId,
  getAllRolePermissions,
};
