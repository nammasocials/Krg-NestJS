import { ApiProperty } from "@nestjs/swagger";
import { ArrayMaxSize, ArrayUnique, IsArray, IsMongoId } from "class-validator";
import { MAX_PRODUCT_IMAGES } from "../product-image.service";

export class ReorderImagesDto {
  @ApiProperty({ type: [String], description: "Every image id of the product, in the new order (first = cover)." })
  @IsArray()
  @ArrayMaxSize(MAX_PRODUCT_IMAGES)
  @ArrayUnique()
  @IsMongoId({ each: true })
  ids!: string[];
}
