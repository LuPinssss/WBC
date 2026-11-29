using AutoMapper;
using WBC.api.Models.Entities;
using WBC.api.Models.DTOs;

namespace WBC.api.Mapping;

public class CellMappingProfile : Profile
{
    public CellMappingProfile()
    {
        // Database entity -> API response
        CreateMap<cell, CellResponseDto>();

        // Create request -> Database entity
        CreateMap<CreateCellDto, cell>()
            .ForMember(dest => dest.Building, opt => opt.MapFrom(src =>
                string.IsNullOrWhiteSpace(src.Building) ? "Main Building" : src.Building.Trim()))
            .ForMember(dest => dest.Block, opt => opt.MapFrom(src =>
                string.IsNullOrWhiteSpace(src.Block) ? null : src.Block.Trim()));

        // Update request -> Existing database entity
        CreateMap<UpdateCellDto, cell>()
            .ForMember(dest => dest.Building, opt => opt.MapFrom(src =>
                string.IsNullOrWhiteSpace(src.Building) ? "Main Building" : src.Building.Trim()))
            .ForMember(dest => dest.Block, opt => opt.MapFrom(src =>
                string.IsNullOrWhiteSpace(src.Block) ? null : src.Block.Trim()));
    }
}