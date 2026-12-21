import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtStrategy } from './jwt.strategy';
import { UsersService } from '../../modules/users/users.service';
import { User } from '../../modules/users/entities/user.entity';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;
  let usersService: UsersService;
  let configService: ConfigService;

  const mockUsersService = {
    findOne: jest.fn(),
  };

  const mockConfigService = {
    get: jest.fn(),
  };

  beforeEach(async () => {
    // Set up mock before creating module
    mockConfigService.get.mockImplementation((key: string) => {
      if (key === 'auth.jwtSecret') {
        return 'test-secret-key-min-32-chars-for-jwt-strategy';
      }
      return null;
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        JwtStrategy,
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: UsersService,
          useValue: mockUsersService,
        },
      ],
    }).compile();

    strategy = module.get<JwtStrategy>(JwtStrategy);
    usersService = module.get<UsersService>(UsersService);
    configService = module.get<ConfigService>(ConfigService);

    jest.clearAllMocks();

    // Reset mock implementation after clear
    mockConfigService.get.mockImplementation((key: string) => {
      if (key === 'auth.jwtSecret') {
        return 'test-secret-key-min-32-chars-for-jwt-strategy';
      }
      return null;
    });
  });

  describe('validate', () => {
    const mockPayload = {
      sub: 'user-id',
      email: 'test@example.com',
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + 3600,
    };

    it('should return user if found and active', async () => {
      const mockUser: User = {
        id: 'user-id',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        isActive: true,
        emailVerified: true,
        failedLoginAttempts: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as User;

      mockUsersService.findOne.mockResolvedValue(mockUser);

      const result = await strategy.validate(mockPayload);

      expect(usersService.findOne).toHaveBeenCalledWith('user-id');
      expect(result).toEqual(mockUser);
    });

    it('should propagate when user not found', async () => {
      mockUsersService.findOne.mockRejectedValue(new NotFoundException());

      await expect(strategy.validate(mockPayload)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw UnauthorizedException if user is inactive', async () => {
      const inactiveUser: User = {
        id: 'user-id',
        email: 'test@example.com',
        isActive: false,
      } as User;

      mockUsersService.findOne.mockResolvedValue(inactiveUser);

      await expect(strategy.validate(mockPayload)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('should reject JWT issued before passwordChangedAt', async () => {
      const pwdChanged = new Date('2025-01-15T12:00:00.000Z');
      const mockUser: User = {
        id: 'user-id',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        isActive: true,
        emailVerified: true,
        failedLoginAttempts: 0,
        passwordChangedAt: pwdChanged,
        createdAt: new Date(),
        updatedAt: new Date(),
      } as User;

      mockUsersService.findOne.mockResolvedValue(mockUser);

      const oldPayload = {
        ...mockPayload,
        iat: Math.floor(pwdChanged.getTime() / 1000) - 3600,
      };

      await expect(strategy.validate(oldPayload)).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  describe('device session binding (#1651)', () => {
    const activeUser = { id: 'user-1', email: 'u@example.test', isActive: true, passwordChangedAt: null };
    const config = {
      get: jest.fn((key: string) => (key === 'auth.jwtSecret' ? 'test-secret-key-min-32-chars-for-jwt-strategy' : null)),
    };

    it('rejects a token whose device session was revoked', async () => {
      const sessions = { findOne: jest.fn().mockResolvedValue(null) };
      const bound = new JwtStrategy(config as any, { findOne: jest.fn().mockResolvedValue({ ...activeUser }) } as any, sessions as any);

      await expect(bound.validate({ sub: 'user-1', email: 'u@example.test', sid: 'sess-gone' })).rejects.toThrow(
        'Session has been revoked',
      );
      expect(sessions.findOne).toHaveBeenCalledWith({ where: { id: 'sess-gone', userId: 'user-1' } });
    });

    it('accepts a token for an active session and exposes its id as the current session', async () => {
      const sessions = { findOne: jest.fn().mockResolvedValue({ id: 'sess-1' }) };
      const bound = new JwtStrategy(config as any, { findOne: jest.fn().mockResolvedValue({ ...activeUser }) } as any, sessions as any);

      await expect(bound.validate({ sub: 'user-1', email: 'u@example.test', sid: 'sess-1' })).resolves.toEqual(
        expect.objectContaining({ id: 'user-1', sessionId: 'sess-1' }),
      );
    });

    it('accepts older tokens without a session id', async () => {
      const sessions = { findOne: jest.fn() };
      const bound = new JwtStrategy(config as any, { findOne: jest.fn().mockResolvedValue({ ...activeUser }) } as any, sessions as any);

      await expect(bound.validate({ sub: 'user-1', email: 'u@example.test' })).resolves.toEqual(
        expect.objectContaining({ id: 'user-1' }),
      );
      expect(sessions.findOne).not.toHaveBeenCalled();
    });
  });
});
