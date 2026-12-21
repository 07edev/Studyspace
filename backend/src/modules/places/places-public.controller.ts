import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser, OptionalAuth, Public } from '../../common/decorators/auth.decorators';
import type { IdentityContext } from '../../common/identity';
import { PageQuery } from '../../common/utils/page';
import { ForwardGeocodeQueryDto, ReverseGeocodeQueryDto } from './dto/place-providers.dto';
import {
  HomeQueryDto,
  PlacesFacetsQueryDto,
  PlacesMapQueryDto,
  PlacesPublicQueryDto,
} from './dto/places-public.dto';
import { PlacesPublicService } from './places-public.service';
import { PlaceProvidersService } from './providers/place-providers.service';

@ApiTags('PlacesPublic')
@Controller()
export class PlacesPublicController {
  constructor(
    private readonly places: PlacesPublicService,
    private readonly providers: PlaceProvidersService,
  ) {}

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @Get('locations/reverse')
  reverseGeocode(@Query() query: ReverseGeocodeQueryDto) {
    return this.providers.reverseGeocode(query);
  }

  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 60 } })
  @Get('locations/geocode')
  forwardGeocode(@Query() query: ForwardGeocodeQueryDto) {
    return this.providers.forwardGeocode(query);
  }

  @OptionalAuth()
  @Get('home')
  home(@Query() query: HomeQueryDto, @CurrentUser() user?: IdentityContext) {
    return this.places.home(query, user?.userId);
  }

  @OptionalAuth()
  @Get('places')
  list(@Query() query: PlacesPublicQueryDto, @CurrentUser() user?: IdentityContext) {
    return this.places.list(query, user?.userId);
  }

  @Public()
  @Get('places/map')
  map(@Query() query: PlacesMapQueryDto) {
    return this.places.map(query);
  }

  @Public()
  @Get('places/facets')
  facets(@Query() query: PlacesFacetsQueryDto) {
    return this.places.facets(query);
  }

  @OptionalAuth()
  @Get('places/:placeId')
  detail(@Param('placeId') placeId: string, @CurrentUser() user?: IdentityContext) {
    return this.places.detail(placeId, user?.userId);
  }

  @OptionalAuth()
  @Get('places/:placeId/similar')
  similar(
    @Param('placeId') placeId: string,
    @Query() query: PageQuery,
    @CurrentUser() user?: IdentityContext,
  ) {
    return this.places.similar(placeId, query, user?.userId);
  }
}
