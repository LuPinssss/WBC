
using AutoMapper;
using WBC.api.Models.Entities;
using WBC.api.Models.DTOs;

namespace WBC.api.Mapping;

public class CellMappingProfile : Profile
{
    public CellMappingProfile()
    {
        // Database entity → API response
        CreateMap<cell, CellResponseDto>();

        // Create request → Database entity
        CreateMap<CreateCellDto, cell>();

        // Update request → Existing database entity
        CreateMap<UpdateCellDto, cell>();
    }
}
