import { IsNotEmpty, IsString, Length } from 'class-validator';

export class MergeAccountsDto {
  /** Public key of the account to merge (source) — will be closed. */
  @IsString()
  @IsNotEmpty()
  @Length(56, 56)
  sourceAccount: string;

  /** Public key of the account that receives all assets. */
  @IsString()
  @IsNotEmpty()
  @Length(56, 56)
  destinationAccount: string;
}
