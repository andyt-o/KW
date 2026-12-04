// HTTP routes for the AI assists: map-scoped suggestions and public-map discovery. Permission checks run in the services.
import { Body, Controller, HttpCode, Param, Post } from "@nestjs/common";
import { Access, Caller, CurrentCaller } from "../auth/access";
import { DiscoverAssistRequestDto, MapAssistRequestDto } from "./dto/assist.dto";
import { DiscoverAssistService } from "../services/discover-assist.service";
import { MapAssistService } from "../services/map-assist.service";

@Controller()
export class AiAssistsController {
  constructor(
    private readonly mapAssist: MapAssistService,
    private readonly discoverAssist: DiscoverAssistService,
  ) {}

  @Post("maps/:mapId/ai-assists")
  @HttpCode(200)
  @Access({ level: "any" })
  async createMapAiAssist(@CurrentCaller() caller: Caller, @Param("mapId") mapId: string, @Body() body: MapAssistRequestDto) {
    return this.mapAssist.run(caller, mapId, body);
  }

  @Post("discover/ai-assists")
  @HttpCode(200)
  @Access({ level: "any" })
  async createDiscoverAiAssist(@CurrentCaller() caller: Caller, @Body() body: DiscoverAssistRequestDto) {
    return this.discoverAssist.run(caller, body);
  }
}
