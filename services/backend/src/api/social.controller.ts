// HTTP routes for chat, comments, the audit log, trash, and collaboration tokens.
import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { Access, Caller, CurrentCaller } from "../auth/access";
import { CollabTokenService } from "../collab/collab-token.service";
import { SocialService } from "../services/social.service";
import { TrashRestoreService } from "../services/trash-restore.service";
import { PageQueryDto } from "./dto/common.dto";
import { ChatQueryDto, MessageBodyDto } from "./dto/plan.dto";

@Controller()
export class SocialController {
  constructor(
    private readonly social: SocialService,
    private readonly collab: CollabTokenService,
    private readonly restore: TrashRestoreService,
  ) {}

  @Get("maps/:mapId/chat/messages")
  @Access({ level: "map", permission: "canView" })
  async listChatMessages(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Query() query: ChatQueryDto) {
    return this.social.listChat(caller, mapId, query);
  }

  @Post("maps/:mapId/chat/messages")
  @HttpCode(201)
  @Access({ level: "map", permission: "canChat" })
  async postChatMessage(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Body() body: MessageBodyDto) {
    return this.social.postChat(caller, mapId, body.body);
  }

  @Delete("maps/:mapId/chat/messages/:messageId")
  @HttpCode(204)
  @Access({ level: "map", permission: "canView" })
  async deleteChatMessage(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("messageId") messageId: string,
  ): Promise<void> {
    await this.social.deleteChat(caller, mapId, messageId);
  }

  @Put("maps/:mapId/chat/messages/:messageId/pin")
  @Access({ level: "map", permission: "canChat" })
  async pinChatMessage(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Param("messageId") messageId: string) {
    return this.social.setPinned(caller, mapId, messageId, true);
  }

  @Delete("maps/:mapId/chat/messages/:messageId/pin")
  @Access({ level: "map", permission: "canChat" })
  async unpinChatMessage(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Param("messageId") messageId: string) {
    return this.social.setPinned(caller, mapId, messageId, false);
  }

  @Get("maps/:mapId/comments")
  @Access({ level: "map", permission: "canView", publicRead: true })
  async listComments(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Query() query: PageQueryDto) {
    return this.social.listComments(caller, mapId, query);
  }

  @Post("maps/:mapId/comments")
  @HttpCode(201)
  @Access({ level: "account", permission: "canView", publicRead: true })
  async createComment(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Body() body: MessageBodyDto) {
    return this.social.createComment(caller, mapId, body.body);
  }

  @Delete("maps/:mapId/comments/:commentId")
  @HttpCode(204)
  @Access({ level: "account", permission: "canView", publicRead: true })
  async deleteOwnComment(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("commentId") commentId: string,
  ): Promise<void> {
    await this.social.deleteOwnComment(caller, mapId, commentId);
  }

  @Put("maps/:mapId/comments/:commentId/hidden")
  @Access({ level: "map", permission: "canModerate" })
  async hideComment(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Param("commentId") commentId: string) {
    return this.social.setCommentHidden(caller, mapId, commentId, true);
  }

  @Delete("maps/:mapId/comments/:commentId/hidden")
  @Access({ level: "map", permission: "canModerate" })
  async unhideComment(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Param("commentId") commentId: string) {
    return this.social.setCommentHidden(caller, mapId, commentId, false);
  }

  @Get("maps/:mapId/audit-log")
  @Access({ level: "map", permission: "canViewAuditLog" })
  async listAuditLog(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Query() query: PageQueryDto) {
    return this.social.listAuditLog(caller, mapId, query);
  }

  @Get("maps/:mapId/trash")
  @Access({ level: "map", permission: "canView" })
  async listTrash(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Query() query: PageQueryDto) {
    return this.social.listTrash(caller, mapId, query);
  }

  @Delete("maps/:mapId/trash")
  @HttpCode(204)
  @Access({ level: "map", permission: "canModerate" })
  async emptyTrash(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string): Promise<void> {
    await this.social.emptyTrash(caller, mapId);
  }

  @Delete("maps/:mapId/trash/:trashItemId")
  @HttpCode(204)
  @Access({ level: "map", permission: "canModerate" })
  async deleteTrashItem(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("trashItemId") trashItemId: string,
  ): Promise<void> {
    await this.social.deleteTrashItem(caller, mapId, trashItemId);
  }

  @Post("maps/:mapId/trash/:trashItemId/restore")
  @HttpCode(200)
  @Access({ level: "map", permission: "canView" })
  async restoreTrashItem(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("trashItemId") trashItemId: string,
  ) {
    return this.restore.restore(caller, mapId, trashItemId);
  }

  @Post("maps/:mapId/collab-tokens")
  @HttpCode(201)
  @Access({ level: "map", permission: "canView" })
  async createCollabToken(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string) {
    return this.collab.issue(caller, mapId);
  }
}
