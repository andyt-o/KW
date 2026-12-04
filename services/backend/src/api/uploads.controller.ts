// HTTP routes for map image uploads: store a multipart image and read a stored image back (contract operations uploadImage and getUpload).
import { Controller, Get, HttpCode, Param, Post, Req, Res } from "@nestjs/common";
import { Access } from "../auth/access";
import { errors } from "../common/errors";
import type { HttpReply, HttpRequest } from "../common/http";
import { UploadsService } from "../services/uploads.service";

@Controller()
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  @Post("maps/:mapId/uploads")
  @HttpCode(201)
  @Access({ level: "map", permission: "canEditMedia" })
  async uploadImage(@Param("mapId") mapId: string, @Req() request: HttpRequest) {
    if (!Buffer.isBuffer(request.body)) {
      throw errors.validation("The upload needs a multipart form body.");
    }
    return this.uploads.store(mapId, request.body, request.headers["content-type"]);
  }

  @Get("maps/:mapId/uploads/:uploadId")
  @Access({ level: "map", permission: "canView" })
  async getUpload(
    @Param("mapId") mapId: string,
    @Param("uploadId") uploadId: string,
    @Res() reply: HttpReply,
  ): Promise<void> {
    const image = await this.uploads.read(mapId, uploadId);
    void reply.header("Content-Type", image.contentType).status(200).send(image.bytes);
  }
}
