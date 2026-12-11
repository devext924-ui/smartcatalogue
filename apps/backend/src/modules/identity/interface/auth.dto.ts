import { IsIn, IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';
import type { OtpChannel } from '../application/otp.service';

export class OtpRequestDto {
  @IsIn(['phone', 'email'])
  channel!: OtpChannel;

  @IsString()
  @IsNotEmpty()
  @MaxLength(254)
  identifier!: string;
}

export class OtpVerifyDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  challengeId!: string;

  @Matches(/^\d{6}$/, { message: 'code must be a 6-digit number' })
  code!: string;
}

export class GoogleSignInDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  idToken!: string;
}

export class RefreshDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  refreshToken!: string;
}

export class LogoutDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  refreshToken!: string;
}
