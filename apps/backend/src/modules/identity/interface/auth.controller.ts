import {
  BadRequestException,
  Body,
  Controller,
  HttpCode,
  HttpException,
  HttpStatus,
  NotImplementedException,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ErrorCode } from '../../../common/http/error-codes';
import { AuthService, GoogleOAuthNotConfiguredError, type AuthTokens } from '../application/auth.service';
import { OtpError } from '../application/otp.service';
import { RefreshTokenError } from '../application/refresh-token.service';
import { GoogleSignInDto, LogoutDto, OtpRequestDto, OtpVerifyDto, RefreshDto } from './auth.dto';

const E164 = /^\+[1-9]\d{6,14}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('otp/request')
  @HttpCode(HttpStatus.OK)
  async requestOtp(@Body() dto: OtpRequestDto): Promise<{ challengeId: string; code?: string }> {
    const pattern = dto.channel === 'phone' ? E164 : EMAIL;
    if (!pattern.test(dto.identifier.trim())) {
      throw new BadRequestException({
        code: ErrorCode.VALIDATION_FAILED,
        message: 'identifier is not valid for the chosen channel.',
        details: [
          {
            field: 'identifier',
            issue: dto.channel === 'phone' ? 'must be E.164 (e.g. +919876543210)' : 'must be a valid email',
          },
        ],
      });
    }
    return this.auth.requestOtp(dto.channel, dto.identifier);
  }

  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  async verifyOtp(@Body() dto: OtpVerifyDto): Promise<AuthTokens> {
    try {
      return await this.auth.verifyOtp(dto.challengeId, dto.code);
    } catch (error) {
      if (error instanceof OtpError) this.throwOtp(error);
      throw error;
    }
  }

  @Post('oauth/google')
  @HttpCode(HttpStatus.OK)
  async googleSignIn(@Body() dto: GoogleSignInDto): Promise<AuthTokens> {
    try {
      return await this.auth.googleSignIn(dto.idToken);
    } catch (error) {
      if (error instanceof GoogleOAuthNotConfiguredError) {
        throw new NotImplementedException({
          code: ErrorCode.INTERNAL,
          message: 'Google sign-in is not configured on this server.',
        });
      }
      if (this.looksLikeJwtVerifyError(error)) {
        throw new UnauthorizedException({
          code: ErrorCode.UNAUTHENTICATED,
          message: 'Invalid Google credential.',
        });
      }
      throw error;
    }
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() dto: RefreshDto): Promise<AuthTokens> {
    try {
      return await this.auth.refresh(dto.refreshToken);
    } catch (error) {
      if (error instanceof RefreshTokenError) this.throwRefresh(error);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Body() dto: LogoutDto): Promise<{ ok: true }> {
    await this.auth.logout(dto.refreshToken);
    return { ok: true };
  }

  private throwOtp(error: OtpError): never {
    if (error.reason === 'too_many_attempts') {
      throw new HttpException(
        { code: ErrorCode.RATE_LIMITED, message: 'Too many attempts; request a new code.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    // Do not disclose which of invalid/expired/consumed/mismatch occurred.
    throw new UnauthorizedException({
      code: ErrorCode.UNAUTHENTICATED,
      message: 'The code is invalid or has expired.',
    });
  }

  private throwRefresh(error: RefreshTokenError): never {
    if (error.reason === 'expired') {
      throw new UnauthorizedException({
        code: ErrorCode.TOKEN_EXPIRED,
        message: 'Refresh token has expired; please sign in again.',
      });
    }
    throw new UnauthorizedException({
      code: ErrorCode.UNAUTHENTICATED,
      message:
        error.reason === 'reuse'
          ? 'Session revoked: refresh token reuse detected. Please sign in again.'
          : 'Invalid refresh token.',
    });
  }

  private looksLikeJwtVerifyError(error: unknown): boolean {
    // jose throws errors whose `code` starts with ERR_JW* or ERR_JOSE*.
    if (error && typeof error === 'object' && 'code' in error) {
      const { code } = error;
      return typeof code === 'string' && (code.startsWith('ERR_JW') || code.startsWith('ERR_JOSE'));
    }
    return false;
  }
}
