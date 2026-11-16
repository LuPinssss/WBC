using AutoMapper;
using WBC.api.Models.Entities;
using WBC.api.Models.DTOs;

namespace WBC.api.Mapping;

public class SeparationRestrictionMappingProfile : Profile
{
    public SeparationRestrictionMappingProfile()
    {
        // Database entity → API response
        CreateMap<separationrestriction, SeparationRestrictionResponseDto>();

        // Create request → Database entity
        CreateMap<CreateSeparationRestrictionDto, separationrestriction>();
        
        // Update request → Existing database entity
        CreateMap<UpdateSeparationRestrictionDto, separationrestriction>();
    }
}