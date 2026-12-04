// HTTP routes for maps, discovery, roles, members, guest passwords, and the signed-in user's ownership offers.
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from "@nestjs/common";
import { Access, Caller, CurrentCaller, requireUser } from "../auth/access";
import { errors } from "../common/errors";
import { hasFields, pickDefined } from "../common/pick";
import { MapsService } from "../services/maps.service";
import { PageQueryDto } from "./dto/common.dto";
import { ChangeMemberRoleDto, CreateMapDto, MapListQueryDto, MapRoleDto, MapRoleUpdateDto, SetGuestPasswordDto, UpdateMapDto } from "./dto/map.dto";

@Controller()
export class MapsController {
  constructor(private readonly maps: MapsService) {}

  @Get("maps")
  @Access({ level: "account" })
  async listMaps(@CurrentCaller() caller: Caller, @Query() query: MapListQueryDto) {
    return this.maps.listForUser(requireUser(caller), query, query.view);
  }

  @Post("maps")
  @HttpCode(201)
  @Access({ level: "account" })
  async createMap(@CurrentCaller() caller: Caller, @Body() body: CreateMapDto) {
    return this.maps.create(requireUser(caller), body);
  }

  @Get("discover")
  @Access({ level: "public" })
  async discoverMaps(@Query() query: PageQueryDto) {
    return this.maps.discover(query);
  }

  @Get("me/ownership-offers")
  @Access({ level: "account" })
  async listMyOwnershipOffers(@CurrentCaller() caller: Caller, @Query() query: PageQueryDto) {
    return this.maps.listMyOwnershipOffers(requireUser(caller), query);
  }

  @Get("maps/:mapId")
  @Access({ level: "map", permission: "canView", publicRead: true })
  async getMap(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string) {
    return this.maps.get(caller, mapId);
  }

  @Patch("maps/:mapId")
  @Access({ level: "map", permission: "canModerate" })
  async updateMap(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Body() body: UpdateMapDto) {
    if (!hasFields(body)) {
      throw errors.validation("Send at least one map field to change.");
    }
    return this.maps.update(caller, mapId, pickDefined(body));
  }

  @Delete("maps/:mapId")
  @HttpCode(204)
  @Access({ level: "map", permission: "canView" })
  async deleteMap(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string): Promise<void> {
    await this.maps.remove(caller, mapId);
  }

  @Get("maps/:mapId/roles")
  @Access({ level: "map", permission: "canView" })
  async listMapRoles(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string) {
    return this.maps.listRoles(caller, mapId);
  }

  @Post("maps/:mapId/roles")
  @HttpCode(201)
  @Access({ level: "map", permission: "canView" })
  async createMapRole(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Body() body: MapRoleDto) {
    return this.maps.createRole(caller, mapId, body.name, body.permissions);
  }

  @Patch("maps/:mapId/roles/:roleId")
  @Access({ level: "map", permission: "canView" })
  async updateMapRole(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("roleId") roleId: string,
    @Body() body: MapRoleUpdateDto,
  ) {
    if (!hasFields(body)) {
      throw errors.validation("Send a role name or permissions to change.");
    }
    return this.maps.updateRole(caller, mapId, roleId, pickDefined(body));
  }

  @Delete("maps/:mapId/roles/:roleId")
  @HttpCode(204)
  @Access({ level: "map", permission: "canView" })
  async deleteMapRole(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("roleId") roleId: string,
  ): Promise<void> {
    await this.maps.deleteRole(caller, mapId, roleId);
  }

  @Get("maps/:mapId/members")
  @Access({ level: "map", permission: "canView" })
  async listMembers(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Query() query: PageQueryDto) {
    return this.maps.listMembers(caller, mapId, query);
  }

  @Patch("maps/:mapId/members/:userId")
  @Access({ level: "map", permission: "canView" })
  async updateMemberRole(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("userId") userId: string,
    @Body() body: ChangeMemberRoleDto,
  ) {
    return this.maps.changeMemberRole(caller, mapId, userId, body.roleId);
  }

  @Delete("maps/:mapId/members/:userId")
  @HttpCode(204)
  @Access({ level: "map", permission: "canView" })
  async removeMember(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("userId") userId: string,
  ): Promise<void> {
    await this.maps.removeMember(caller, mapId, userId);
  }

  @Put("maps/:mapId/members/me/guest-password")
  @HttpCode(204)
  @Access({ level: "map", permission: "canView" })
  async setGuestPassword(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Body() body: SetGuestPasswordDto,
  ): Promise<void> {
    if (body.password === undefined) {
      throw errors.validation("Send a password of 1 to 16 characters, or null to clear it.");
    }
    await this.maps.setGuestPassword(caller, mapId, body.password);
  }
}
