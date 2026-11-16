using AutoMapper;
using WBC.api.Models.Entities;
using WBC.api.Models.DTOs;

namespace WBC.api.Mapping;

public class PrisonerMappingProfile : Profile
{
    public PrisonerMappingProfile()
    {
        // Database entity → API response
        CreateMap<prisoner, PrisonerResponseDto>();

        // Create request → Database entity
        CreateMap<CreatePrisonerDto, prisoner>();

        // Update request → Existing database entity
        CreateMap<UpdatePrisonerDto, prisoner>();
    }
}