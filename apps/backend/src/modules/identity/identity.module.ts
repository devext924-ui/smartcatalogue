import { Module } from '@nestjs/common';
import { AppConfigService } from '../../common/config/app-config.service';
import { AccessService } from './application/access.service';
import { AuthService } from './application/auth.service';
import { type GoogleIdTokenVerifier, JoseGoogleVerifier } from './application/google-verifier';
import { type OtpStore, OtpService } from './application/otp.service';
import { type RefreshTokenStore, RefreshTokenService } from './application/refresh-token.service';
import { TokenService } from './application/token.service';
import { GOOGLE_VERIFIER } from './identity.constants';
import { IdentityRepository } from './infrastructure/identity.repository';
import { AuthController } from './interface/auth.controller';

/**
 * Identity & Access context: OTP + Google sign-in, JWT access tokens, rotating
 * refresh tokens with reuse detection.
 *
 * The application services take plain config/port objects (not Nest providers)
 * so they are unit-testable in isolation; the factories below adapt the
 * repository's methods into the RefreshTokenStore / OtpStore ports and read
 * config from the validated environment.
 */
@Module({
  controllers: [AuthController],
  providers: [
    IdentityRepository,
    {
      provide: TokenService,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): TokenService =>
        new TokenService({
          secret: config.get('JWT_ACCESS_SECRET'),
          issuer: config.get('JWT_ISSUER'),
          ttlSeconds: config.get('ACCESS_TOKEN_TTL_SECONDS'),
        }),
    },
    {
      provide: RefreshTokenService,
      inject: [IdentityRepository, AppConfigService],
      useFactory: (repo: IdentityRepository, config: AppConfigService): RefreshTokenService => {
        const store: RefreshTokenStore = {
          create: (input) => repo.createRefreshToken(input),
          findByHash: (hash) => repo.findRefreshByHash(hash),
          revoke: (id, at) => repo.revokeRefresh(id, at),
          revokeFamily: (familyId, at) => repo.revokeRefreshFamily(familyId, at),
        };
        return new RefreshTokenService(store, config.get('REFRESH_TOKEN_TTL_DAYS'));
      },
    },
    {
      provide: OtpService,
      inject: [IdentityRepository, AppConfigService],
      useFactory: (repo: IdentityRepository, config: AppConfigService): OtpService => {
        const store: OtpStore = {
          create: (input) => repo.createOtp(input),
          registerAttempt: (id, max) => repo.registerOtpAttempt(id, max),
          consumeIfActive: (id) => repo.consumeOtpIfActive(id),
          describe: (id) => repo.describeOtp(id),
        };
        return new OtpService(store, {
          pepper: config.get('OTP_PEPPER'),
          ttlSeconds: config.get('OTP_TTL_SECONDS'),
          maxAttempts: config.get('OTP_MAX_ATTEMPTS'),
          devEcho: config.get('OTP_DEV_ECHO'),
        });
      },
    },
    {
      provide: GOOGLE_VERIFIER,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): GoogleIdTokenVerifier | null => {
        const clientId = config.get('GOOGLE_OAUTH_CLIENT_ID');
        return clientId ? new JoseGoogleVerifier(clientId) : null;
      },
    },
    AuthService,
    AccessService,
  ],
  exports: [IdentityRepository, TokenService, AccessService],
})
export class IdentityModule {}
