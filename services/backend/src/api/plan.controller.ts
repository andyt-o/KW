// HTTP routes for stops, geocoding, places, promotions, route options, and map styles.
import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Res } from "@nestjs/common";
import type { HttpReply } from "../common/http";
import { Access, Caller, CurrentCaller, requireUser } from "../auth/access";
import { errors } from "../common/errors";
import { hasFields, pickDefined } from "../common/pick";
import { PlanService } from "../services/plan.service";
import { PageQueryDto } from "./dto/common.dto";
import { CreatePlaceDto, GeocodeQueryDto, PlacePromotionsQueryDto, RouteOptionPatchDto, RouteOptionsDto, StopBodyDto } from "./dto/plan.dto";

@Controller()
export class PlanController {
  constructor(private readonly plan: PlanService) {}

  @Get("maps/:mapId/stops")
  @Access({ level: "map", permission: "canView" })
  async listStops(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Query() query: PageQueryDto) {
    return this.plan.listStops(caller, mapId, query);
  }

  @Post("maps/:mapId/stops")
  @HttpCode(201)
  @Access({ level: "map", permission: "canEditStops" })
  async createStop(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Body() body: StopBodyDto) {
    return this.plan.createStop(caller, mapId, body);
  }

  @Patch("maps/:mapId/stops/:stopId")
  @Access({ level: "map", permission: "canEditStops" })
  async updateStop(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("stopId") stopId: string,
    @Body() body: StopBodyDto,
  ) {
    if (!hasFields(body)) {
      throw errors.validation("Send at least one stop field to change.");
    }
    return this.plan.updateStop(caller, mapId, stopId, pickDefined(body));
  }

  @Delete("maps/:mapId/stops/:stopId")
  @HttpCode(204)
  @Access({ level: "map", permission: "canEditStops" })
  async deleteStop(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Param("stopId") stopId: string): Promise<void> {
    await this.plan.deleteStop(caller, mapId, stopId);
  }

  @Get("geocode")
  @Access({ level: "account" })
  async geocode(@CurrentCaller() caller: Caller, @Query() query: GeocodeQueryDto) {
    if ((query.biasLat === undefined) !== (query.biasLng === undefined)) {
      throw errors.validation("Send biasLat and biasLng together, or neither.");
    }
    return this.plan.geocode(requireUser(caller), query.q, query.lang, query.biasLat, query.biasLng);
  }

  @Post("places")
  @Access({ level: "account" })
  async createPlace(@Body() body: CreatePlaceDto, @Res() reply: HttpReply): Promise<void> {
    const result = await this.plan.createPlace(body.candidateToken);
    void reply.status(result.created ? 201 : 200).send(result.place);
  }

  @Get("places/:placeId/promotions")
  @Access({ level: "account" })
  async listPlacePromotions(@Param("placeId") placeId: string, @Query() query: PlacePromotionsQueryDto) {
    return this.plan.listPromotions(placeId, query);
  }

  @Get("maps/:mapId/route-options")
  @Access({ level: "map", permission: "canView" })
  async listRouteOptions(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Query() query: PageQueryDto) {
    return this.plan.listRouteOptions(caller, mapId, query);
  }

  @Post("maps/:mapId/route-options")
  @HttpCode(201)
  @Access({ level: "map", permission: "canEditRoutes" })
  async createRouteOptions(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Body() body: RouteOptionsDto) {
    return this.plan.createRouteOptions(caller, mapId, body);
  }

  @Patch("maps/:mapId/route-options/:routeOptionId")
  @Access({ level: "map", permission: "canEditRoutes" })
  async updateRouteOption(
    @CurrentCaller() caller: Caller,
    @Param("mapId") mapId: string,
    @Param("routeOptionId") routeOptionId: string,
    @Body() body: RouteOptionPatchDto,
  ) {
    return this.plan.setPreferredRoute(caller, mapId, routeOptionId, body.isPreferred);
  }

  @Get("map-styles")
  @Access({ level: "public" })
  listMapStyles() {
    return this.plan.listMapStyles();
  }

  @Get("map-styles/test/style.json")
  @Access({ level: "public" })
  testMapStyle() {
    return this.plan.testMapStyle();
  }
}
